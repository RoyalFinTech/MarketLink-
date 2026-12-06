'use strict';

const { randomUUID } = require('crypto');
const db = require('../src/config/db');
const {
  assertOwnedUploadReference,
  deleteFile,
} = require('../src/modules/uploads/service');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

async function createSchema() {
  await db.pool.query(`
    CREATE TABLE IF NOT EXISTS file_uploads (
      id uuid PRIMARY KEY,
      uploaded_by uuid NOT NULL,
      file_url text NOT NULL,
      file_type text NOT NULL,
      purpose text NOT NULL,
      storage_backend text NOT NULL DEFAULT 'database',
      content_bytes bytea,
      deleted_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS cod_cash_remittances (proof_url text);
    CREATE TABLE IF NOT EXISTS customers (user_id uuid PRIMARY KEY, profile_photo_url text);
    CREATE TABLE IF NOT EXISTS vendors (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid,
      id_document_url text,
      shop_photo_url text,
      logo_url text,
      banner_url text
    );
    CREATE TABLE IF NOT EXISTS riders (
      user_id uuid PRIMARY KEY,
      id_document_url text,
      license_document_url text,
      vehicle_photo_url text,
      profile_photo_url text
    );
    CREATE TABLE IF NOT EXISTS product_images (image_url text);
    CREATE TABLE IF NOT EXISTS affiliate_marketer_applications (
      identity_document_file_id uuid,
      selfie_file_id uuid,
      address_proof_file_id uuid
    );
  `);
}

async function insertUpload(ownerId) {
  const id = randomUUID();
  const url = 'https://api.marketlink.test/api/v1/uploads/' + id + '/content';
  await db.pool.query(
    'INSERT INTO file_uploads (id,uploaded_by,file_url,file_type,purpose,storage_backend,content_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, ownerId, url, 'image', 'product-image', 'database', Buffer.from('test')]
  );
  return { id, url };
}

async function attachmentWins() {
  const ownerId = randomUUID();
  const upload = await insertUpload(ownerId);
  let signalAcquired;
  let releaseAttachment;
  const lockAcquired = new Promise(resolve => { signalAcquired = resolve; });
  const attachmentGate = new Promise(resolve => { releaseAttachment = resolve; });

  const attach = db.withTransaction(async client => {
    await assertOwnedUploadReference(
      upload.url, ownerId, 'product-image', 'image', 'Product image', client
    );
    signalAcquired();
    await attachmentGate;
    await client.query('INSERT INTO product_images (image_url) VALUES ($1)', [upload.url]);
  });

  await lockAcquired;
  let deletionSettled = false;
  const deletion = deleteFile(upload.id, ownerId, ['customer']).then(
    value => { deletionSettled = true; return { value }; },
    error => { deletionSettled = true; return { error }; }
  );
  await wait(150);
  assert(!deletionSettled, 'Deletion did not wait for the attachment transaction row lock');

  releaseAttachment();
  await attach;
  const outcome = await deletion;
  assert(outcome.error && outcome.error.statusCode === 409 && outcome.error.code === 'FILE_IN_USE',
    'Deletion should reject after the concurrent attachment commits');
  const row = await db.pool.query('SELECT deleted_at FROM file_uploads WHERE id=$1', [upload.id]);
  assert(row.rows[0] && row.rows[0].deleted_at === null, 'Attached upload must remain active');
  console.log('PASS attachment-first: FOR SHARE serialized deletion and retained the attached upload');
}

async function deletionWins() {
  const ownerId = randomUUID();
  const upload = await insertUpload(ownerId);
  await db.pool.query(`
    CREATE OR REPLACE FUNCTION pr127_pause_soft_delete() RETURNS trigger AS $$
    BEGIN
      IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        PERFORM pg_sleep(1.2);
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS pr127_pause_soft_delete_trigger ON file_uploads;
    CREATE TRIGGER pr127_pause_soft_delete_trigger
      BEFORE UPDATE OF deleted_at ON file_uploads
      FOR EACH ROW EXECUTE FUNCTION pr127_pause_soft_delete();
  `);

  const deletion = deleteFile(upload.id, ownerId, ['customer']);
  await wait(200);
  let attachError = null;
  try {
    await db.withTransaction(client => assertOwnedUploadReference(
      upload.url, ownerId, 'product-image', 'image', 'Product image', client
    ));
  } catch (error) {
    attachError = error;
  }
  await deletion;
  assert(attachError && attachError.code === 'UPLOAD_NOT_FOUND',
    'Attachment must fail after deletion commits and marks the upload inactive');
  const row = await db.pool.query('SELECT deleted_at FROM file_uploads WHERE id=$1', [upload.id]);
  assert(row.rows[0] && row.rows[0].deleted_at, 'Deletion must leave the upload soft-deleted');
  await db.pool.query('DROP TRIGGER IF EXISTS pr127_pause_soft_delete_trigger ON file_uploads');
  await db.pool.query('DROP FUNCTION IF EXISTS pr127_pause_soft_delete()');
  console.log('PASS deletion-first: FOR UPDATE prevented attachment to an upload being deleted');
}

async function main() {
  assert(process.env.DATABASE_URL, 'DATABASE_URL is required for this isolated PostgreSQL test');
  try {
    await createSchema();
    await attachmentWins();
    await deletionWins();
    console.log('PASS PR #127 PostgreSQL upload concurrency integration checks');
  } finally {
    await db.pool.query('DROP TRIGGER IF EXISTS pr127_pause_soft_delete_trigger ON file_uploads').catch(() => {});
    await db.pool.query('DROP FUNCTION IF EXISTS pr127_pause_soft_delete()').catch(() => {});
    await db.pool.query(`
      DROP TABLE IF EXISTS affiliate_marketer_applications;
      DROP TABLE IF EXISTS product_images;
      DROP TABLE IF EXISTS riders;
      DROP TABLE IF EXISTS vendors;
      DROP TABLE IF EXISTS customers;
      DROP TABLE IF EXISTS cod_cash_remittances;
      DROP TABLE IF EXISTS file_uploads;
    `).catch(() => {});
    await db.pool.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
