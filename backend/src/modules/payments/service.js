// src/modules/payments/service.js
'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../../config/db');
const { AppError } = require('../../middleware/errorHandler');
const logger = require('../../utils/logger');
const adminTotp = require('../auth/totp');
const modemPay = require('../../integrations/modempay');
const ordersService = require('../orders/service');
const notificationsService = require('../notifications/service');
const dahaWalletService = require('../wallets/service');

const modemAdapter = {
  name: 'modempay',
  charge: async ({ amount, currency, metadata, idempotencyKey, method, accountNumber }) => {
    const result = await modemPay.createPaymentIntent({
      amount, currency,
      metadata: { ...metadata, payment_method: method },
      title: 'MarketLink Order Payment',
      description: 'Payment for MarketLink order ' + metadata.orderId,
      returnUrl: process.env.MODEM_PAY_RETURN_URL,
      cancelUrl: process.env.MODEM_PAY_CANCEL_URL,
      callbackUrl: process.env.MODEM_PAY_CALLBACK_URL,
      network: method,
      accountNumber,
      idempotencyKey,
    });
    return {
      reference: result.reference,
      paymentIntentId: result.paymentIntentId,
      paymentLink: result.paymentLink,
      authorizationUrl: result.paymentLink,
      intentSecret: result.intentSecret,
      nextStep: result.nextStep || null,
      status: result.status || null,
      providerStatus: result.status || null,
    };
  },
  refund: async () => { throw new AppError('Refund processing is not enabled in MarketLink yet.', 503, 'PROVIDER_UNAVAILABLE'); },
  verify: async () => { throw new AppError('Payments are confirmed only through verified payment notifications or status checks.', 409, 'WEBHOOK_CONFIRMATION_REQUIRED'); },
};
const stripeAdapter = { name:'stripe', charge:async()=>{throw new AppError('Stripe integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, refund:async()=>{throw new AppError('Stripe integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, verify:async()=>{throw new AppError('Stripe integration is not configured.',503,'PROVIDER_UNAVAILABLE');} };
const paystackAdapter = { name:'paystack', charge:async()=>{throw new AppError('Paystack integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, refund:async()=>{throw new AppError('Paystack integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, verify:async()=>{throw new AppError('Paystack integration is not configured.',503,'PROVIDER_UNAVAILABLE');} };
const flutterwaveAdapter = { name:'flutterwave', charge:async()=>{throw new AppError('Flutterwave integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, refund:async()=>{throw new AppError('Flutterwave integration is not configured.',503,'PROVIDER_UNAVAILABLE');}, verify:async()=>{throw new AppError('Flutterwave integration is not configured.',503,'PROVIDER_UNAVAILABLE');} };
const PROVIDERS = { modempay:modemAdapter, wave:modemAdapter, afrimoney:modemAdapter, qmoney:modemAdapter, stripe:stripeAdapter, paystack:paystackAdapter, flutterwave:flutterwaveAdapter };
async function checkIdempotency(key){const {rows}=await query("SELECT * FROM payments WHERE provider_ref = $1 AND status IN ('confirmed','pending')",[key]);return rows.length?rows[0]:null;}
async function releaseOrderInventoryAfterPaymentFailure(orderId,paymentId,reason,releaseInventory=true){
  return withTransaction(async(client)=>{
    // Every failure path follows the same order-first lock order as cancellation,
    // refund and provider webhooks. The payment must still be pending under lock.
    const {rows:[order]}=await client.query(
      'SELECT id,status,payment_status FROM orders WHERE id=$1 FOR UPDATE',[orderId]);
    if(!order)return{released:false,reason:'ORDER_NOT_FOUND'};
    if(order.payment_status==='confirmed')return{released:false,reason:'PAYMENT_ALREADY_CONFIRMED'};
    const {rows:[payment]}=await client.query(
      'SELECT id,status FROM payments WHERE id=$1 AND order_id=$2 FOR UPDATE',[paymentId,orderId]);
    if(!payment)return{released:false,reason:'PAYMENT_NOT_FOUND'};
    if(payment.status!=='pending')return{released:false,reason:'PAYMENT_NOT_PENDING'};
    await client.query(
      "UPDATE payments SET status='failed' WHERE id=$1 AND status='pending'",[paymentId]);
    if(!releaseInventory)return{released:false,reason:'PAYMENT_FAILED_STOCK_HELD'};
    if(!['pending','accepted','preparing','awaiting_rider'].includes(order.status)){
      return{released:false,reason:'ORDER_NOT_RELEASEABLE'};
    }
    const failureReason=reason||'Payment failed; inventory released.';
    const {rows:items}=await client.query(
      'SELECT product_id,quantity FROM order_items WHERE order_id=$1',[orderId]);
    for(const item of items){
      const {rows:[restored]}=await client.query(
        'UPDATE inventory SET quantity=quantity+$1 WHERE product_id=$2 AND variant_id IS NULL AND quantity IS NOT NULL RETURNING product_id',
        [item.quantity,item.product_id]);
      if(!restored)throw new AppError(
        'Payment failed, but MarketLink could not restore the reserved inventory. The failure transaction was rolled back for Admin reconciliation.',
        409,'PAYMENT_FAILURE_INVENTORY_RESTORE_FAILED');
    }
    await client.query(
      "UPDATE orders SET status='cancelled',payment_status='failed',cancellation_reason=$2 WHERE id=$1",
      [orderId,failureReason]);
    await client.query(
      "INSERT INTO order_status_history (order_id,status,note) VALUES($1,'cancelled',$2)",
      [orderId,failureReason]);
    await client.query(
      "UPDATE deliveries SET status='cancelled' WHERE order_id=$1 AND status NOT IN ('delivered','cancelled')",
      [orderId]);
    return{released:true};
  });
}


async function payOrderFromDahaWallet({ orderId, requestedAmount, customerId }) {
  const result=await withTransaction(async (client) => {
    const { rows: [order] } = await client.query(
      'SELECT id,customer_id,total,payment_status,payment_method FROM orders WHERE id=$1 AND customer_id=$2 FOR UPDATE',
      [orderId, customerId]
    );
    if (!order) throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    if (String(order.payment_method || '').toLowerCase() !== 'wallet') {
      throw new AppError('The selected payment method does not match this order. Return to checkout and place the order again.', 409, 'PAYMENT_METHOD_MISMATCH');
    }

    const { rows: [existing] } = await client.query(
      "SELECT * FROM payments WHERE order_id=$1 AND method='wallet' AND status='confirmed' ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [orderId]
    );
    if (existing) return { payment: existing, action: 'wallet_paid', status: 'confirmed', existing: true };
    if (order.payment_status === 'confirmed') throw new AppError('This order has already been paid.', 409, 'ALREADY_PAID');
    if (Math.abs(requestedAmount - Number(order.total)) > 0.01) {
      throw new AppError('Payment amount does not match the order total.', 400, 'AMOUNT_MISMATCH');
    }

    await client.query(
      "INSERT INTO wallets (user_id,balance,currency) VALUES ($1,0,'GMD') ON CONFLICT (user_id) DO NOTHING",
      [customerId]
    );
    const { rows: [wallet] } = await client.query(
      'SELECT id,balance FROM wallets WHERE user_id=$1 FOR UPDATE',
      [customerId]
    );
    if (!wallet) throw new AppError('DAHA Wallet is not available for this account.', 404, 'WALLET_NOT_FOUND');

    const { rows: [pending] } = await client.query(
      "SELECT COALESCE(SUM(COALESCE(wallet_debit_amount,amount)),0) AS amount FROM withdrawals WHERE user_id=$1 AND status IN ('processing','payout_pending')",
      [customerId]
    );
    const available = Number(wallet.balance) - Number(pending?.amount || 0);
    if (available + 0.0001 < requestedAmount) {
      throw new AppError(
        'Insufficient DAHA Wallet balance. Available: D ' + Math.max(0,available).toFixed(2) +
        '. Deposit funds into DAHA Wallet, then retry checkout.',
        400,
        'INSUFFICIENT_WALLET_BALANCE'
      );
    }

    const paymentId = crypto.randomUUID();
    const providerRef = 'daha-wallet-' + paymentId;
    const { rows: [payment] } = await client.query(
      "INSERT INTO payments (id,order_id,method,provider_ref,amount,currency,status,paid_at) VALUES ($1,$2,'wallet',$3,$4,'GMD','confirmed',now()) RETURNING *",
      [paymentId, orderId, providerRef, requestedAmount]
    );
    const { rows: [debitedWallet] } = await client.query(
      'UPDATE wallets SET balance=balance-$1,updated_at=now() WHERE id=$2 RETURNING balance',
      [requestedAmount, wallet.id]
    );
    const nextBalance = Number(debitedWallet.balance);
    await client.query(
      "INSERT INTO transactions (wallet_id,type,category,amount,balance_after,reference_type,reference_id,description) VALUES ($1,'debit','purchase',$2,$3,'order',$4,'DAHA Wallet payment for MarketLink order')",
      [wallet.id,requestedAmount,nextBalance,orderId]
    );
    await client.query("UPDATE orders SET payment_status='confirmed' WHERE id=$1",[orderId]);
    await client.query(
      "INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id) VALUES ($1,'payment_confirmed','DAHA Wallet payment complete',$2,'payment',$3)",
      [customerId,'Your DAHA Wallet payment of D ' + requestedAmount.toFixed(2) + ' is confirmed.',paymentId]
    );
    return { payment, action: 'wallet_paid', status: 'confirmed', walletBalance: nextBalance, vendorId:order.vendor_id, orderId:order.id, orderNumber:order.order_number, amount:requestedAmount };
  });
  if(result&&result.orderId&&!result.existing){
    try{
      const {rows:[vendorOrder]}=await query('SELECT vendor_id,order_number FROM orders WHERE id=$1',[result.orderId]);
      if(vendorOrder)await notifyVendorPaymentConfirmed({
        vendorId:vendorOrder.vendor_id,orderId:result.orderId,orderNumber:vendorOrder.order_number,
        amount:result.amount,method:'wallet'
      });
    }catch(error){logger.warn('Vendor DAHA Wallet alert deferred',{orderId:result.orderId,error:error.message});}
  }
  return result;
}

async function initiatePayment({ orderId, method, amount, currency='GMD', customerId, accountNumber }) {
  if (!['cod','wallet','wave','afrimoney','qmoney','modempay'].includes(String(method || '').toLowerCase())) {
    throw new AppError('Choose Cash on Delivery, DAHA Wallet, Wave, AfriMoney or QMoney.', 400, 'UNSUPPORTED_METHOD');
  }
  method = String(method).toLowerCase();
  const requestedAmount = Number(amount);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) throw new AppError('Payment amount must be greater than zero.', 400, 'INVALID_AMOUNT');
  if (String(currency || 'GMD').toUpperCase() !== 'GMD') throw new AppError('MarketLink checkout currently supports Gambian Dalasi (GMD).', 400, 'INVALID_CURRENCY');

  if (method === 'wallet') {
    return payOrderFromDahaWallet({ orderId, requestedAmount, customerId });
  }
  if(method!=='cod'&&(!modemPay.isConfigured()||!modemPay.isWebhookConfigured())) throw new AppError('Secure mobile-money checkout is not available yet. Choose Pay on Delivery or DAHA Wallet.',503,'PROVIDER_UNAVAILABLE');
  if(method!=='cod'&&modemPay.isH2H()&&!modemPay.isH2HApproved()) throw new AppError('Direct mobile-money checkout is not available yet. Choose Pay on Delivery or DAHA Wallet.',503,'PROVIDER_UNAVAILABLE');
  if(modemPay.isH2H()&&!['cod','wave','afrimoney','qmoney'].includes(method)) throw new AppError('Choose Wave, AfriMoney or QMoney for direct mobile-money checkout.',400,'UNSUPPORTED_METHOD');
  if (method!=='cod'&&!modemPay.isH2H()&&requestedAmount<10) throw new AppError('Mobile-money checkout requires a minimum payment of D 10.00.',400,'BELOW_PROVIDER_MINIMUM');
  let providerAccountNumber=accountNumber;
  if(modemPay.isH2H()&&method!=='cod'){
    const nationalAccountNumber=String(accountNumber||'').replace(/\D/g,'');
    if(!/^(87|83|86)\d{7}$/.test(nationalAccountNumber)) throw new AppError('Enter the full 9-digit Gambian mobile-money number beginning 87, 83 or 86.',400,'INVALID_ACCOUNT_NUMBER');
    // Modem Pay H2H takes seven subscriber digits separately from the selected network.
    providerAccountNumber=nationalAccountNumber.slice(2);
  }

  // Reserve a pending payment while holding the order lock, so two requests cannot
  // both start a provider charge for the same order and method.
  const reservation = await withTransaction(async (client) => {
    const { rows: [order] } = await client.query(
      'SELECT id, customer_id, total, payment_status, payment_method FROM orders WHERE id=$1 AND customer_id=$2 FOR UPDATE',
      [orderId, customerId]
    );
    if (!order) throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    if (String(order.payment_method || '').toLowerCase() !== method) {
      throw new AppError('The selected payment method does not match this order. Return to checkout and place the order again.', 409, 'PAYMENT_METHOD_MISMATCH');
    }
    if (order.payment_status === 'confirmed') throw new AppError('Order is already paid.', 400, 'ALREADY_PAID');
    if (Math.abs(requestedAmount - Number(order.total)) > 0.01) throw new AppError('Payment amount does not match the order total.', 400, 'AMOUNT_MISMATCH');

    const { rows: [existing] } = await client.query(
      "SELECT * FROM payments WHERE order_id=$1 AND method=$2 AND status IN ('pending','confirmed') ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [orderId, method]
    );
    if (existing) return { existing, order };

    if (method === 'cod') {
      const { rows: [payment] } = await client.query(
        "INSERT INTO payments (order_id, method, amount, currency, status) VALUES ($1,'cod',$2,'GMD','pending') RETURNING *",
        [orderId, requestedAmount]
      );
      return { payment, order, cashOnDelivery: true };
    }

    const paymentId = crypto.randomUUID();
    const idempotencyKey = 'marketlink-payment-' + paymentId;
    const { rows: [payment] } = await client.query(
      "INSERT INTO payments (id, order_id, method, provider_ref, amount, currency, status) VALUES ($1,$2,$3,$4,$5,'GMD','pending') RETURNING *",
      [paymentId, orderId, method, idempotencyKey, requestedAmount]
    );
    return { payment, order, idempotencyKey };
  });

  if (reservation.existing) {
    return {
      existing: true,
      payment: reservation.existing,
      action: reservation.existing.status === 'confirmed' ? 'confirmed' : 'pending',
    };
  }
  if (reservation.cashOnDelivery) return { payment: reservation.payment, action: 'cod_pending' };

  const payment = reservation.payment;
  const provider = PROVIDERS[method];
  if (!provider) {
    await query("UPDATE payments SET status='failed' WHERE id=$1", [payment.id]);
    throw new AppError('Payment method is not supported.', 400, 'UNSUPPORTED_METHOD');
  }

  let chargeResult;
  try {
    chargeResult = await provider.charge({
      amount: requestedAmount,
      currency: 'GMD',
      method,
      accountNumber:providerAccountNumber,
      idempotencyKey: reservation.idempotencyKey,
      metadata: { orderId, customerId, paymentId: payment.id },
    });
  } catch (err) {
    if(err&&err.code==='MODEM_PAY_NETWORK_ERROR'){
      logger.warn('Modem Pay initiation outcome is unknown; keeping payment pending for reconciliation',{paymentId:payment.id,orderId,method});
      const {rows:[pendingAttempt]}=await query('SELECT * FROM payments WHERE id=$1',[payment.id]);
      return {payment:pendingAttempt||payment,action:'continue',status:'pending',providerStatus:'unknown'};
    }
    const releaseInventory = Boolean(err && (
      err.code === 'PROVIDER_UNAVAILABLE' ||
      (Number(err.status) >= 400 && Number(err.status) < 500)
    ));
    try {
      await releaseOrderInventoryAfterPaymentFailure(
        orderId,payment.id,err.error||'Payment initiation failed.',releaseInventory);
    } catch (failureHandlingError) {
      logger.error('Could not reconcile failed payment attempt',{
        paymentId:payment.id,orderId,error:failureHandlingError.message
      });
    }
    throw err;
  }

  const { rows: [updatedPayment] } = await query(
    "UPDATE payments SET provider_ref=$2 WHERE id=$1 RETURNING *",
    [payment.id, String(chargeResult.reference || reservation.idempotencyKey)]
  );

  const nextStep = chargeResult.nextStep || null;
  const redirectUrl = chargeResult.paymentLink || chargeResult.authorizationUrl || null;
  if (modemPay.isH2H()) {
    return {
      payment: updatedPayment,
      action: nextStep && nextStep.openExternal && (nextStep.launch_url || redirectUrl) ? 'redirect' : 'continue',
      redirectUrl,
      nextStep,
      providerStatus: chargeResult.status || chargeResult.providerStatus || 'pending',
    };
  }
  return {
    payment: updatedPayment,
    action: 'redirect',
    redirectUrl,
    providerStatus: chargeResult.status || chargeResult.providerStatus || 'pending',
  };
}
async function findOwnedPayment(paymentId, actorId, roles) {
  const { rows: [payment] } = await query(
    'SELECT p.*, o.customer_id FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1',
    [paymentId]
  );
  if (!payment) throw new AppError('Payment not found.',404,'PAYMENT_NOT_FOUND');
  const isAdmin=(roles||[]).some(r=>['admin','super_admin'].includes(r));
  if (!isAdmin && String(payment.customer_id)!==String(actorId)) throw new AppError('You are not allowed to view this payment.',403,'FORBIDDEN');
  return payment;
}

async function continuePayment(paymentId, { action, pin }, actorId, roles) {
  const payment = await findOwnedPayment(paymentId, actorId, roles);
  if (payment.status === 'confirmed') return { payment, status:'completed', confirmed:true };
  if (payment.status !== 'pending') throw new AppError('This payment attempt is no longer active. Start a new payment from checkout.',409,'PAYMENT_NOT_ACTIVE');
  if (!modemPay.isH2H()) throw new AppError('This payment requires the secure hosted checkout selected for this transaction.',409,'PAYMENT_FLOW_MISMATCH');

  let providerResponse;
  if (action === 'confirm') providerResponse = await modemPay.confirmCharge(payment.provider_ref);
  else if (action === 'pin') providerResponse = await modemPay.finalizeCharge(payment.provider_ref, pin);
  else throw new AppError('Choose a valid payment confirmation action.',400,'INVALID_PAYMENT_ACTION');

  // A confirm/finalize response is not proof that the customer has paid. Reconcile
  // against the provider transaction endpoint, then wait for the signed webhook if pending.
  let statusData = null;
  try { statusData = await getPaymentStatus(paymentId, actorId, roles); }
  catch (err) {
    logger.warn('Modem Pay status check deferred after customer confirmation',{paymentId,error:err.message});
  }
  return {
    submitted:true,
    providerStatus:String((providerResponse && providerResponse.status) || 'processing').toLowerCase(),
    status:statusData ? statusData.status : 'pending',
    payment:statusData ? statusData.payment : payment,
  };
}

async function getPaymentStatus(paymentId, actorId, roles) {
  let payment = await findOwnedPayment(paymentId, actorId, roles);
  if (payment.status !== 'pending' || !modemPay.isH2H()) {
    return { payment, status:payment.status === 'confirmed' ? 'completed' : payment.status };
  }

  const transaction = await modemPay.getTransaction(payment.provider_ref);
  const providerStatus = String(transaction && transaction.status || 'pending').toLowerCase();
  const nextStep = transaction && (transaction.next_step || transaction.nextStep) || {
    openExternal: Boolean(transaction && (transaction.open_external || transaction.openExternal)),
    launch_url: transaction && (transaction.launch_url || transaction.payment_link) || null,
    auth_mode: transaction && (transaction.auth_mode || transaction.authMode) || null,
    auth_length: transaction && (transaction.auth_length || transaction.authLength) || null,
    confirmation_steps: transaction && (transaction.confirmation_steps || transaction.confirmationSteps) || null
  };
  if (providerStatus === 'completed') {
    const amount = Number(transaction.amount);
    const currency = String(transaction.currency || '').toUpperCase();
    const metadataOrderId = transaction.metadata && transaction.metadata.orderId;
    if (!Number.isFinite(amount) || Math.abs(amount - Number(payment.amount)) > 0.01 || currency !== 'GMD') {
      logger.error('Modem Pay transaction mismatch during status reconciliation',{
        paymentId,orderId:payment.order_id,expectedAmount:payment.amount,receivedAmount:transaction.amount,
        expectedCurrency:payment.currency,receivedCurrency:transaction.currency,
      });
      throw new AppError('The provider transaction does not match this order. MarketLink has not marked it as paid.',409,'PAYMENT_RECONCILIATION_MISMATCH');
    }
    if (metadataOrderId && String(metadataOrderId) !== String(payment.order_id)) {
      logger.error('Modem Pay transaction reference does not match order',{paymentId,orderId:payment.order_id,providerOrderId:metadataOrderId});
      throw new AppError('The provider transaction does not match this order.',409,'PAYMENT_RECONCILIATION_MISMATCH');
    }
    payment = await markPaymentConfirmed(paymentId);
    try { await ordersService.settleOrderFinancials(payment.order_id); }
    catch (e) { logger.warn('Settlement deferred after payment status reconciliation',{paymentId,orderId:payment.order_id,error:e.message}); }
    return { payment, status:'completed', providerStatus };
  }

  if (['failed','cancelled','abandoned','expired'].includes(providerStatus)) {
    try {
      await releaseOrderInventoryAfterPaymentFailure(
        payment.order_id,paymentId,'The payment provider reported '+providerStatus+'.',true);
    } catch (e) {
      logger.error('Could not reconcile provider payment failure',{
        paymentId,orderId:payment.order_id,error:e.message
      });
    }
    payment = await findOwnedPayment(paymentId, actorId, roles);
    return { payment, status:payment.status==='failed'?'failed':'pending', providerStatus };
  }
  return { payment, status:providerStatus === 'processing' ? 'processing' : 'pending', providerStatus, nextStep, redirectUrl:nextStep && nextStep.launch_url || null };
}

async function confirmPayment(paymentId,actorId,roles){
  const payment=await findOwnedPayment(paymentId,actorId,roles);
  const roleList=Array.isArray(roles)?roles:[];
  const isAdmin=roleList.some(r=>['admin','super_admin'].includes(r));
  if(payment.method==='cod'){
    if(!isAdmin)throw new AppError('Only admins can confirm collected cash for Pay on Delivery orders.',403,'FORBIDDEN');
    const {rows:[remittance]}=await query("SELECT status FROM cod_cash_remittances WHERE payment_id=$1",[paymentId]);
    if(!remittance||remittance.status!=='verified')throw new AppError('Verify the rider’s Wave or AfriMoney cash deposit reference before confirming this Pay on Delivery payment.',409,'COD_REMITTANCE_NOT_VERIFIED');
    const {rows:[order]}=await query('SELECT status FROM orders WHERE id=$1',[payment.order_id]);
    if(!order||order.status!=='delivered'){
      throw new AppError('COD cash can only be reconciled after the order is marked delivered.',409,'COD_NOT_DELIVERED');
    }
    const actor={
      userId:actorId,
      role:roleList.includes('super_admin')?'super_admin':'admin'
    };
    const confirmed=payment.status==='confirmed'?payment:await markPaymentConfirmed(paymentId,actor);
    // COD confirmations run after delivery. Do not hide a confirmed payment if
    // settlement fails: the Admin queue includes confirmed-but-unsettled items
    // so this path can safely retry without creating another wallet credit.
    const settlement=await ordersService.settleOrderFinancials(payment.order_id);
    return {payment:confirmed,settlement};
  }
  if(payment.status==='confirmed')return payment;
  if(PROVIDERS[payment.method]&&PROVIDERS[payment.method]!==modemAdapter){
    await PROVIDERS[payment.method].verify(payment.provider_ref);
  }else{
    throw new AppError('This payment is confirmed by the payment service notification.',409,'WEBHOOK_CONFIRMATION_REQUIRED');
  }
  const confirmed=await markPaymentConfirmed(paymentId);
  try{
    await ordersService.settleOrderFinancials(payment.order_id);
  }catch(e){
    logger.warn('Settlement deferred after payment confirmation',{paymentId,orderId:payment.order_id,error:e.message});
  }
  return confirmed;
}

async function listPendingCodPayments({page=1,limit=30}={}){
  const page_=Math.max(parseInt(page)||1,1);
  const limit_=Math.min(Math.max(parseInt(limit)||30,1),100);
  const offset=(page_-1)*limit_;
  const {rows}=await query(
    `SELECT p.id AS payment_id,p.amount,p.currency,p.status AS payment_record_status,p.created_at,
            o.id AS order_id,o.order_number,o.total,o.status AS order_status,
            o.payment_status,o.placed_at,r.id AS remittance_id,r.status AS remittance_status,
            customer.full_name AS customer_name,
            v.business_name AS vendor_name,
            d.status AS delivery_status,
            rider.full_name AS rider_name
     FROM payments p
     JOIN orders o ON o.id=p.order_id
     JOIN users customer ON customer.id=o.customer_id
     LEFT JOIN vendors v ON v.user_id=o.vendor_id
     LEFT JOIN deliveries d ON d.order_id=o.id
     LEFT JOIN users rider ON rider.id=d.rider_id
     LEFT JOIN commission_records cr ON cr.order_id=o.id
     LEFT JOIN cod_cash_remittances r ON r.payment_id=p.id
     WHERE p.method='cod'
       AND o.status='delivered'
       AND (
         p.status='pending'
         OR (p.status='confirmed' AND COALESCE(cr.status,'')<>'paid')
       )
     ORDER BY p.created_at ASC
     LIMIT $1 OFFSET $2`,
    [limit_,offset]
  );
  return rows;
}


function getCodRemittanceInstructions(){
  const waveNumber=String(process.env.MARKETLINK_COD_WAVE_ACCOUNT_NUMBER||'').replace(/\D/g,'');
  const waveName=String(process.env.MARKETLINK_COD_WAVE_ACCOUNT_NAME||'').trim();
  const afriNumber=String(process.env.MARKETLINK_COD_AFRIMONEY_ACCOUNT_NUMBER||'').replace(/\D/g,'');
  const afriName=String(process.env.MARKETLINK_COD_AFRIMONEY_ACCOUNT_NAME||'').trim();
  const validNumber=value=>/^(87|86|83)\d{7}$/.test(value);
  return {
    currency:'GMD',
    methods:{
      wave:{configured:validNumber(waveNumber)&&!!waveName,accountNumber:validNumber(waveNumber)?waveNumber:null,accountName:waveName||null},
      afrimoney:{configured:validNumber(afriNumber)&&!!afriName,accountNumber:validNumber(afriNumber)?afriNumber:null,accountName:afriName||null}
    }
  };
}

async function submitCodCashRemittance({paymentId,riderId,providerReference,depositMethod='wave',proofFileId}){
  const reference=String(providerReference||'').trim();
  if(reference.length<4||reference.length>120)throw new AppError('Enter the Wave deposit reference from your receipt.',400,'COD_REMITTANCE_REFERENCE_REQUIRED');
  const method=String(depositMethod||'wave').toLowerCase();
  if(!['wave','afrimoney'].includes(method))throw new AppError('Choose Wave or AfriMoney for the cash remittance.',400,'COD_REMITTANCE_METHOD_INVALID');
  const destination=getCodRemittanceInstructions().methods[method];
  if(!destination||!destination.configured)throw new AppError('MarketLink has not published a verified collection account for this deposit method yet. Contact Admin before sending cash.',503,'COD_REMITTANCE_DESTINATION_NOT_CONFIGURED');
  if(!proofFileId||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(proofFileId)))throw new AppError('Upload a clear receipt image or PDF before submitting the cash remittance.',400,'COD_REMITTANCE_PROOF_REQUIRED');
  const proofUrl=String(process.env.API_PUBLIC_URL||process.env.PUBLIC_API_URL||process.env.RENDER_EXTERNAL_URL||'https://marketlink-gambia.onrender.com').replace(/\/+$/,'')+'/api/v1/uploads/'+proofFileId+'/content';
  try {
    return await withTransaction(async(client)=>{
    // Serialize receipt submission against deletion. Whichever operation locks
    // the file row first wins; a deleted file can never be attached afterwards.
    const {rows:[file]}=await client.query(
      "SELECT id FROM file_uploads WHERE id=$1 AND uploaded_by=$2 AND purpose='cod-remittance-document' AND deleted_at IS NULL FOR UPDATE",
      [proofFileId,riderId]
    );
    if(!file)throw new AppError('The receipt file could not be verified. Upload it again from this rider account.',403,'COD_REMITTANCE_PROOF_INVALID');
    const {rows:[payment]}=await client.query(
      `SELECT p.id,p.order_id,p.amount,p.currency,p.method,p.status AS payment_status,
              o.status AS order_status,o.payment_status AS order_payment_status,
              d.id AS delivery_id,d.rider_id,d.status AS delivery_status
       FROM payments p JOIN orders o ON o.id=p.order_id
       JOIN deliveries d ON d.order_id=o.id
       WHERE p.id=$1 FOR UPDATE OF p,o,d`,[paymentId]);
    if(!payment)throw new AppError('Pay on Delivery payment not found.',404,'COD_PAYMENT_NOT_FOUND');
    if(payment.method!=='cod')throw new AppError('This order is not a Pay on Delivery order.',400,'COD_METHOD_REQUIRED');
    if(String(payment.rider_id)!==String(riderId))throw new AppError('Only the rider assigned to this order can submit its cash remittance.',403,'COD_REMITTANCE_FORBIDDEN');
    if(payment.order_status!=='delivered'||payment.delivery_status!=='delivered')throw new AppError('Mark the delivery complete before submitting the cash remittance.',409,'COD_REMITTANCE_NOT_DELIVERED');
    if(payment.payment_status==='confirmed'||payment.order_payment_status==='confirmed')throw new AppError('This order payment has already been confirmed.',409,'COD_ALREADY_CONFIRMED');
    const amount=Number(payment.amount);
    const {rows:[existing]}=await client.query('SELECT * FROM cod_cash_remittances WHERE payment_id=$1 FOR UPDATE',[paymentId]);
    if(existing&&existing.status!=='rejected')return existing;
    if(existing){
      const {rows:[updated]}=await client.query(
        `UPDATE cod_cash_remittances SET rider_id=$1,amount=$2,deposit_method=$3,
          provider_reference=$4,proof_url=$5,status='submitted',submitted_at=now(),
          reviewed_by=NULL,reviewed_at=NULL,review_note=NULL,updated_at=now()
         WHERE id=$6 RETURNING *`,
        [riderId,amount,method,reference,proofUrl||null,existing.id]);
      return updated;
    }
    const {rows:[created]}=await client.query(
      `INSERT INTO cod_cash_remittances
        (payment_id,order_id,rider_id,amount,deposit_method,provider_reference,proof_url)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [paymentId,payment.order_id,riderId,amount,method,reference,proofUrl||null]);
    return created;
    });
  } catch(error) {
    if(error&&error.code==='23505'&&error.constraint==='idx_cod_remittance_provider_reference') {
      throw new AppError('This deposit reference has already been submitted for another COD payment. Check the receipt and enter the correct reference.',409,'COD_REMITTANCE_REFERENCE_DUPLICATE');
    }
    throw error;
  }
}
async function listMyCodCashRemittances(riderId,{page=1,limit=20}={}){
  const page_=Math.max(parseInt(page,10)||1,1),limit_=Math.min(Math.max(parseInt(limit,10)||20,1),50),offset=(page_-1)*limit_;
  const {rows}=await query(
    `SELECT r.id,r.order_id,r.payment_id,r.amount,r.currency,r.deposit_method,
            r.provider_reference,r.proof_url,r.status,r.submitted_at,r.reviewed_at,r.review_note,
            o.order_number
     FROM cod_cash_remittances r JOIN orders o ON o.id=r.order_id
     WHERE r.rider_id=$1 ORDER BY r.submitted_at DESC LIMIT $2 OFFSET $3`,
    [riderId,limit_,offset]);
  return rows;
}

async function listCodCashRemittances({page=1,limit=30,status='submitted'}={}){
  const page_=Math.max(parseInt(page,10)||1,1),limit_=Math.min(Math.max(parseInt(limit,10)||30,1),100),offset=(page_-1)*limit_;
  const allowed=['submitted','verified','rejected','all'];
  const filter=allowed.includes(String(status))?String(status):'submitted';
  const selectSql=`SELECT r.id,r.payment_id,r.order_id,r.rider_id,r.amount,r.currency,r.deposit_method,
            r.provider_reference,r.proof_url,r.status,r.submitted_at,r.reviewed_at,r.review_note,
            o.order_number,o.total,o.status AS order_status,o.payment_status,
            rider.full_name AS rider_name,v.business_name AS vendor_name
     FROM cod_cash_remittances r JOIN orders o ON o.id=r.order_id
     JOIN users rider ON rider.id=r.rider_id
     LEFT JOIN vendors v ON v.user_id=o.vendor_id`;
  // Keep each placeholder layout explicit. This avoids dynamically numbered
  // LIMIT/OFFSET placeholders drifting from the selected status filter.
  const {rows}=filter==='all'
    ? await query(selectSql+` ORDER BY r.submitted_at ASC LIMIT $1 OFFSET $2`,[limit_,offset])
    : await query(selectSql+` WHERE r.status=$1 ORDER BY r.submitted_at ASC LIMIT $2 OFFSET $3`,[filter,limit_,offset]);
  return rows;
}

async function verifyCodCashRemittance(remittanceId,actor,decision='verified',note='',pin,totpCode){
  pin=String(pin||'');totpCode=String(totpCode||'');
  if(!['verified','rejected'].includes(decision))throw new AppError('Invalid cash remittance decision.',400,'COD_REMITTANCE_DECISION_INVALID');
  const {rows:[remittance]}=await withTransaction(async(client)=>{
    // Enforce the account's configured factor; never silently fall back from TOTP to PIN.
    const {rows:[admin]}=await client.query('SELECT pin_hash,status,COALESCE(admin_totp_enabled,FALSE) AS admin_totp_enabled,admin_totp_secret_encrypted,admin_totp_last_used_step FROM users WHERE id=$1 FOR UPDATE',[actor.id]);
    if(!admin||admin.status!=='active')throw new AppError('Your administrator account is not active.',403,'ADMIN_ACCOUNT_NOT_ACTIVE');
    if(admin.admin_totp_enabled){
      if(!/^\d{6}$/.test(totpCode))throw new AppError('Enter the current 6-digit authenticator code to review this remittance.',400,'COD_REMITTANCE_TOTP_REQUIRED');
      let secret;
      try{secret=adminTotp.decryptSecret(admin.admin_totp_secret_encrypted);}catch{throw new AppError('Authenticator configuration needs administrator recovery.',503,'ADMIN_TOTP_CONFIGURATION_ERROR');}
      const usedStep=adminTotp.matchingStep(secret,totpCode);
      if(usedStep===null)throw new AppError('Incorrect authenticator code. No remittance decision was saved.',401,'INVALID_ADMIN_TOTP');
      if(admin.admin_totp_last_used_step!==null&&admin.admin_totp_last_used_step!==undefined&&usedStep<=Number(admin.admin_totp_last_used_step))throw new AppError('This authenticator code has already been used. Wait for the next code.',401,'ADMIN_TOTP_REPLAYED');
      await client.query('UPDATE users SET admin_totp_last_used_step=$1 WHERE id=$2',[usedStep,actor.id]);
    }else{
      if(!/^\d{4}$/.test(pin))throw new AppError('Enter your 4-digit Admin PIN to approve or reject this remittance.',400,'COD_REMITTANCE_PIN_REQUIRED');
      if(!admin.pin_hash||!await bcrypt.compare(pin,admin.pin_hash))throw new AppError('Incorrect Admin PIN. No remittance decision was saved.',401,'INVALID_COD_REMITTANCE_PIN');
    }
    const {rows:[reference]}=await client.query('SELECT payment_id FROM cod_cash_remittances WHERE id=$1',[remittanceId]);
    if(!reference)throw new AppError('Cash remittance record not found.',404,'COD_REMITTANCE_NOT_FOUND');
    const {rows:[paymentCheck]}=await client.query(
      `SELECT p.method,p.amount,p.status AS payment_status,o.status AS order_status,
              d.status AS delivery_status,d.rider_id
       FROM payments p JOIN orders o ON o.id=p.order_id
       JOIN deliveries d ON d.order_id=o.id
       WHERE p.id=$1 FOR UPDATE OF p,o,d`,[reference.payment_id]);
    if(!paymentCheck||paymentCheck.method!=='cod')throw new AppError('The linked COD payment could not be validated.',409,'COD_PAYMENT_INVALID');
    const {rows:[r]}=await client.query('SELECT * FROM cod_cash_remittances WHERE id=$1 FOR UPDATE',[remittanceId]);
    if(!r||String(r.payment_id)!==String(reference.payment_id))throw new AppError('Cash remittance record changed during review. Reload the queue and try again.',409,'COD_REMITTANCE_CHANGED');
    if(Math.abs(Number(paymentCheck.amount)-Number(r.amount))>0.01)throw new AppError('The remittance amount no longer matches the order payment.',409,'COD_REMITTANCE_AMOUNT_MISMATCH');
    if(paymentCheck.order_status!=='delivered'||paymentCheck.delivery_status!=='delivered')throw new AppError('The order must remain delivered before its cash remittance can be verified.',409,'COD_REMITTANCE_NOT_DELIVERED');
    if(String(paymentCheck.rider_id)!==String(r.rider_id))throw new AppError('The remittance rider no longer matches the assigned delivery rider.',409,'COD_REMITTANCE_RIDER_MISMATCH');
    if(r.status===decision)return{rows:[r]};
    if(r.status!=='submitted')throw new AppError('This remittance has already been reviewed.',409,'COD_REMITTANCE_ALREADY_REVIEWED');
    const {rows:[updated]}=await client.query(
      `UPDATE cod_cash_remittances SET status=$1,reviewed_by=$2,reviewed_at=now(),
        review_note=$3,updated_at=now() WHERE id=$4 RETURNING *`,
      [decision,actor.id,String(note||'').trim().slice(0,500)||null,remittanceId]);
    await client.query(
      `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,after_data)
       VALUES($1,$2,$3,'cod_cash_remittance',$4,$5)`,
      [actor.id,actor.role||'admin','payment.cod_remittance_'+decision,remittanceId,
       JSON.stringify({paymentId:r.payment_id,orderId:r.order_id,amount:Number(r.amount),reference:r.provider_reference,note:String(note||'').trim().slice(0,500),factor:admin.admin_totp_enabled?'totp':'pin'})]);
    return{rows:[updated]};
  });
  if(decision==='rejected')return{remittance,settlement:null};
  const {rows:[payment]}=await query('SELECT * FROM payments WHERE id=$1',[remittance.payment_id]);
  if(!payment)throw new AppError('Payment record is missing. The remittance is verified but payment confirmation needs Admin attention.',409,'COD_PAYMENT_MISSING');
  const confirmed=payment.status==='confirmed'?payment:await markPaymentConfirmed(payment.id,{userId:actor.id,role:actor.role||'admin'});
  const settlement=await ordersService.settleOrderFinancials(remittance.order_id);
  return{remittance,payment:confirmed,settlement};
}

async function notifyVendorPaymentConfirmed({vendorId,orderId,orderNumber,amount,method}){
  if(!vendorId)return;
  try{
    const {rows:[vendor]}=await query(
      'SELECT u.id,u.phone,u.email FROM users u JOIN vendors v ON v.user_id=u.id WHERE u.id=$1',
      [vendorId]
    );
    if(!vendor)return;
    await notificationsService.send({
      userId:vendor.id,
      type:'order_payment_confirmed',
      title:'Customer payment confirmed',
      body:'Payment of D '+Number(amount||0).toFixed(2)+' for order '+(orderNumber||orderId)+' is confirmed. You may continue the order workflow.',
      referenceType:'order',referenceId:orderId,
      channels:{push:true,sms:true,phone:vendor.phone||null,email:!!(vendor.email&&(process.env.RESEND_API_KEY||process.env.SENDGRID_API_KEY)),emailAddress:vendor.email||null,
        data:{orderId:String(orderId),orderNumber:String(orderNumber||''),paymentMethod:String(method||'')}}
    });
  }catch(error){logger.warn('Vendor payment confirmation notification deferred',{orderId,error:error.message});}
}

async function markPaymentConfirmed(paymentId,actor=null){
  const outcome=await withTransaction(async(client)=>{
    // All payment mutation paths lock the order before its payment row.
    const {rows:[paymentReference]}=await client.query(
      'SELECT order_id FROM payments WHERE id=$1',[paymentId]);
    if(!paymentReference)throw new AppError('Payment not found.',404,'PAYMENT_NOT_FOUND');
    const {rows:[order]}=await client.query(
      'SELECT id,customer_id,total,status,order_number FROM orders WHERE id=$1 FOR UPDATE',
      [paymentReference.order_id]);
    if(!order)throw new AppError('The order linked to this payment was not found.',404,'ORDER_NOT_FOUND');
    const {rows:[payment]}=await client.query(
      'SELECT * FROM payments WHERE id=$1 AND order_id=$2 FOR UPDATE',[paymentId,paymentReference.order_id]);
    if(!payment)throw new AppError('Payment not found.',404,'PAYMENT_NOT_FOUND');
    if(payment.status==='confirmed')return {payment,newlyConfirmed:false};
    if(payment.status!=='pending') throw new AppError('This payment is no longer pending and cannot be confirmed again. Finance must reconcile its terminal status before any manual confirmation.',409,'PAYMENT_TERMINAL_STATE');
    const {rows:[updated]}=await client.query(
      `UPDATE payments SET status='confirmed',paid_at=now() WHERE id=$1 RETURNING *`,
      [paymentId]
    );
    await client.query("UPDATE orders SET payment_status='confirmed' WHERE id=$1",[payment.order_id]);
    if(order){
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
         VALUES ($1,'payment_confirmed','Payment Confirmed ✅',$2,'payment',$3)`,
        [order.customer_id,'Your payment of D '+order.total+' has been confirmed.',paymentId]
      );
    }
    // Cash collection is an offline event, so retain an actor and order snapshot
    // in the same transaction as the payment confirmation.
    if(payment.method==='cod'&&actor&&actor.userId){
      await client.query(
        `INSERT INTO admin_action_logs
           (actor_id,actor_role,action,entity_type,entity_id,after_data)
         VALUES ($1,$2,'payment.cod_cash_confirmed','payment',$3,$4)`,
        [actor.userId,actor.role,paymentId,JSON.stringify({
          order_id:payment.order_id,
          order_number:order&&order.order_number||null,
          amount:Number(payment.amount),
          currency:payment.currency||'GMD',
          order_status:order&&order.status||null
        })]
      );
    }
    logger.info('Payment confirmed',{paymentId,orderId:payment.order_id,method:payment.method});
    return {payment:updated,newlyConfirmed:true,orderId:order.id,orderNumber:order.order_number,amount:Number(payment.amount),method:payment.method};
  });
  if(outcome.newlyConfirmed){
    try{
      const {rows:[vendorOrder]}=await query('SELECT vendor_id FROM orders WHERE id=$1',[outcome.orderId]);
      if(vendorOrder)await notifyVendorPaymentConfirmed({
        vendorId:vendorOrder.vendor_id,orderId:outcome.orderId,orderNumber:outcome.orderNumber,
        amount:outcome.amount,method:outcome.method
      });
    }catch(error){logger.warn('Vendor payment confirmation alert deferred',{orderId:outcome.orderId,error:error.message});}
  }
  return outcome.payment;
}
async function processWebhook({ event, rawBody }) {
  if (String(event?.event || '').startsWith('transfer.')) {
    const withdrawalsSvc = require('../withdrawals/service');
    return withdrawalsSvc.processProviderWebhook(event);
  }
  if (!event || !event.event) throw new AppError('Invalid payment event.', 400, 'INVALID_WEBHOOK');

  const eventType = String(event.event);
  const payload = event.payload || {};
  const metadata = payload.metadata || {};
  const providerRefs = [
    payload.payment_intent_id,
    payload.paymentIntentId,
    payload.id,
    payload.transaction_reference,
    payload.transaction_id,
    payload.transactionId,
    payload.reference,
  ].filter(Boolean).map(String);
  const eventKey = payload.transaction_reference || payload.id || payload.payment_intent_id ||
    crypto.createHash('sha256').update(rawBody || JSON.stringify(event)).digest('hex');
  const eventId = String(eventType + ':' + eventKey);

  const result = await withTransaction(async (client) => {
    const { rows: inserted } = await client.query(
      "INSERT INTO payment_webhook_events (provider,event_id,event_type,payload) VALUES ('modempay',$1,$2,$3) ON CONFLICT (provider,event_id) DO NOTHING RETURNING id",
      [eventId, eventType, JSON.stringify(event)]
    );
    if (!inserted.length) return { duplicate: true, eventId, eventType };

    if (eventType === 'charge.succeeded') {
      if (String(payload.status || '').toLowerCase() !== 'completed') {
        logger.warn('Ignoring non-completed Modem Pay success event', { eventId, status: payload.status });
        return { processed: true, ignored: true, eventId, eventType, reason: 'status_not_completed' };
      }

      const depositOutcome = await dahaWalletService.processDepositWebhook(client, payload, eventId);
      if (depositOutcome) return depositOutcome;

      const orderId = metadata.orderId || metadata.order_id;
      if (!orderId) {
        logger.warn('Modem Pay charge has no MarketLink orderId metadata', { eventId });
        return { processed: true, ignored: true, eventId, eventType, reason: 'missing_order_id' };
      }

      // Match cancellation's lock order: lock the order before the payment row.
      // This prevents a customer cancellation racing a successful provider event.
      const { rows: [orderState] } = await client.query(
        'SELECT id,status,payment_status FROM orders WHERE id=$1 FOR UPDATE', [String(orderId)]
      );
      if (!orderState) {
        logger.warn('Modem Pay success event references a missing order', { eventId, orderId });
        return { processed: true, ignored: true, eventId, eventType, reason: 'order_not_found' };
      }
      // A late provider success must never revive a cancelled order. Keep the
      // event and pending payment visible for Finance reconciliation instead.
      if (orderState.status === 'cancelled') {
        logger.error('Modem Pay reported a successful charge for a cancelled order; manual reconciliation required', {
          eventId, orderId, paymentStatus: orderState.payment_status,
        });
        return { processed: true, ignored: true, eventId, eventType, reason: 'order_cancelled_reconciliation_required' };
      }

      const paymentId = metadata.paymentId || metadata.payment_id;
      let payment = null;
      if (paymentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(paymentId))) {
        const { rows: [byId] } = await client.query(
          "SELECT p.* FROM payments p WHERE p.id=$1 AND p.order_id=$2 AND p.method IN ('modempay','wave','afrimoney','qmoney') AND p.status='pending' FOR UPDATE",
          [String(paymentId), String(orderId)]
        );
        payment = byId || null;
      }
      if (!payment && providerRefs.length) {
        const { rows: [byReference] } = await client.query(
          "SELECT p.* FROM payments p WHERE p.order_id=$1 AND p.provider_ref=ANY($2::text[]) AND p.method IN ('modempay','wave','afrimoney','qmoney') AND p.status='pending' ORDER BY p.created_at DESC LIMIT 1 FOR UPDATE",
          [String(orderId), providerRefs]
        );
        payment = byReference || null;
      }
      if (!payment) {
        logger.warn('Signed Modem Pay success event did not match a pending MarketLink payment', {
          eventId, orderId, providerRefs,
        });
        return { processed: true, ignored: true, eventId, eventType, reason: 'payment_not_matched' };
      }

      const providerAmount = Number(payload.amount);
      if (!Number.isFinite(providerAmount) || Math.abs(providerAmount - Number(payment.amount)) > 0.01) {
        logger.error('Modem Pay amount mismatch', {
          eventId, orderId, paymentId: payment.id, expected: payment.amount, received: payload.amount,
        });
        return { processed: true, ignored: true, eventId, eventType, reason: 'amount_mismatch' };
      }
      if (String(payload.currency || '').toUpperCase() !== String(payment.currency || 'GMD').toUpperCase()) {
        logger.error('Modem Pay currency mismatch', {
          eventId, orderId, paymentId: payment.id, expected: payment.currency, received: payload.currency,
        });
        return { processed: true, ignored: true, eventId, eventType, reason: 'currency_mismatch' };
      }

      await client.query("UPDATE payments SET status='confirmed',paid_at=now() WHERE id=$1", [payment.id]);
      await client.query("UPDATE orders SET payment_status='confirmed' WHERE id=$1", [payment.order_id]);
      const { rows: [order] } = await client.query(
        'SELECT customer_id,vendor_id,total,order_number FROM orders WHERE id=$1',
        [payment.order_id]
      );
      if (order) {
        await client.query(
          "INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id) VALUES ($1,'payment_confirmed','Payment Confirmed ✅',$2,'payment',$3)",
          [order.customer_id, 'Your payment of D ' + order.total + ' has been confirmed.', payment.id]
        );
      }
      logger.info('Modem Pay charge confirmed', { eventId, orderId, paymentId: payment.id });
      return { processed: true, eventId, eventType, paymentId: payment.id, orderId, vendorId:order&&order.vendor_id||null, orderNumber:order&&order.order_number||null, paymentAmount:Number(payment.amount), paymentMethod:payment.method };
    }

    if (['charge.cancelled','charge.failed','charge.expired','payment_intent.cancelled','payment_intent.expired'].includes(eventType)) {
      await dahaWalletService.failDepositWebhook(client, payload, eventType);
      const orderId = metadata.orderId || metadata.order_id;
      const paymentId = metadata.paymentId || metadata.payment_id;
      // Keep the same order-first lock order used by success webhooks and
      // customer cancellation, so failed-payment events cannot deadlock them.
      let lockedOrder = null;
      if (orderId) {
        const { rows: [orderRow] } = await client.query(
          'SELECT id,status,payment_status FROM orders WHERE id=$1 FOR UPDATE', [String(orderId)]
        );
        lockedOrder = orderRow || null;
      }
      let payment = null;

      if (lockedOrder && orderId && paymentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(paymentId))) {
        const { rows: [byId] } = await client.query(
          "SELECT p.* FROM payments p WHERE p.id=$1 AND p.order_id=$2 AND p.method IN ('modempay','wave','afrimoney','qmoney') AND p.status='pending' FOR UPDATE",
          [String(paymentId), String(orderId)]
        );
        payment = byId || null;
      }
      if (!payment && lockedOrder && orderId && providerRefs.length) {
        const { rows: [byReference] } = await client.query(
          "SELECT p.* FROM payments p WHERE p.order_id=$1 AND p.provider_ref=ANY($2::text[]) AND p.method IN ('modempay','wave','afrimoney','qmoney') AND p.status='pending' ORDER BY p.created_at DESC LIMIT 1 FOR UPDATE",
          [String(orderId), providerRefs]
        );
        payment = byReference || null;
      }

      if (payment) {
        const providerAmount = Number(payload.amount);
        if (!Number.isFinite(providerAmount) || Math.abs(providerAmount - Number(payment.amount)) > 0.01) return { processed:true,ignored:true,eventId,eventType,reason:'amount_mismatch' };
        if (String(payload.currency || '').toUpperCase() !== String(payment.currency || 'GMD').toUpperCase()) return { processed:true,ignored:true,eventId,eventType,reason:'currency_mismatch' };
        const refs=[...new Set(providerRefs)];
        const initialRef='marketlink-payment-'+payment.id;
        let verifiedRef=payment.provider_ref;
        if(verifiedRef&&verifiedRef!==initialRef){if(!refs.includes(String(verifiedRef)))return {processed:true,ignored:true,eventId,eventType,reason:'provider_reference_mismatch'};}
        else {if(refs.length!==1)return {processed:true,ignored:true,eventId,eventType,reason:'provider_reference_ambiguous'};verifiedRef=refs[0];}
        await client.query("UPDATE payments SET provider_ref=$2,status='failed' WHERE id=$1 AND status='pending'",[payment.id,verifiedRef]);
        const order = lockedOrder;
        if (order && !['cancelled','delivered'].includes(order.status)) {
          const { rows: items } = await client.query('SELECT product_id,quantity FROM order_items WHERE order_id=$1',[payment.order_id]);
          for (const item of items) {
            const {rows:[restored]}=await client.query('UPDATE inventory SET quantity=quantity+$1 WHERE product_id=$2 AND variant_id IS NULL AND quantity IS NOT NULL RETURNING product_id',[item.quantity,item.product_id]);
            if(!restored)throw new AppError('Payment failed, but MarketLink could not restore the reserved inventory. The failure transaction was rolled back for Admin reconciliation.',409,'PAYMENT_FAILURE_INVENTORY_RESTORE_FAILED');
          }
          await client.query("UPDATE orders SET status='cancelled',payment_status='failed',cancellation_reason=$2 WHERE id=$1",[payment.order_id,'Payment failed or expired; inventory released.']);
          await client.query("INSERT INTO order_status_history (order_id,status,note) VALUES($1,'cancelled',$2)",[payment.order_id,'Payment failed or expired; inventory released.']);
          await client.query("UPDATE deliveries SET status='cancelled' WHERE order_id=$1 AND status NOT IN ('delivered','cancelled')",[payment.order_id]);
        } else if (order) await client.query("UPDATE orders SET payment_status='failed' WHERE id=$1 AND payment_status<>'confirmed'",[payment.order_id]);
      }
    }

    return { processed: true, eventId, eventType };
  });

  if (result?.paymentId && result?.orderId) {
    try {
      await ordersService.settleOrderFinancials(result.orderId);
    } catch (err) {
      logger.warn('Settlement deferred after provider webhook', {
        eventId, orderId: result.orderId, error: err.message,
      });
    }
  }
  if(result&&result.vendorId&&result.paymentId&&!result.duplicate&&!result.ignored){
    await notifyVendorPaymentConfirmed({
      vendorId:result.vendorId,orderId:result.orderId,orderNumber:result.orderNumber,
      amount:result.paymentAmount,method:result.paymentMethod
    });
  }
  return result;
}

async function refund(paymentId,{amount,reason},actor){
  const outcome=await withTransaction(async(client)=>{
    const {rows:[paymentReference]}=await client.query(
      'SELECT order_id FROM payments WHERE id=$1',[paymentId]);
    if(!paymentReference)throw new AppError('Payment not found.',404,'PAYMENT_NOT_FOUND');
    const {rows:[customerOrder]}=await client.query(
      'SELECT id,customer_id,status FROM orders WHERE id=$1 FOR UPDATE',[paymentReference.order_id]);
    if(!customerOrder)throw new AppError('The customer order linked to this payment was not found.',409,'REFUND_ORDER_MISSING');
    const {rows:[payment]}=await client.query(
      'SELECT * FROM payments WHERE id=$1 AND order_id=$2 FOR UPDATE',[paymentId,paymentReference.order_id]);
    if(!payment)throw new AppError('Payment not found.',404,'PAYMENT_NOT_FOUND');
    const {rows:[existingReversal]}=await client.query(
      'SELECT * FROM financial_reversals WHERE payment_id=$1 FOR UPDATE',[paymentId]);
    if(payment.refund_status==='processed'||payment.status==='refunded'||existingReversal?.status==='completed')
      throw new AppError('A refund has already been completed for this payment.',409,'ALREADY_REFUNDED');
    if(payment.refund_status==='requested'&&!existingReversal)
      throw new AppError('A refund request is already awaiting reconciliation. Admin must inspect the payment before retrying.',409,'REFUND_ALREADY_REQUESTED');
    if(payment.status!=='confirmed')
      throw new AppError('Only confirmed payments can be refunded.',400,'NOT_CONFIRMED');

    const paymentAmount=Math.round(Number(payment.amount)*100)/100;
    const requestedAmount=existingReversal?Number(existingReversal.amount):(amount==null?paymentAmount:Number(amount));
    const refundAmount=Math.round(requestedAmount*100)/100;
    if(!Number.isFinite(requestedAmount)||!Number.isFinite(refundAmount)||refundAmount<=0||refundAmount>paymentAmount)
      throw new AppError('Enter a valid refund amount not exceeding the payment amount.',400,'INVALID_AMOUNT');
    if(Math.abs(refundAmount-paymentAmount)>0.001)
      throw new AppError('Partial refunds are not enabled yet. Process a full refund so the customer ledger and revenue reconciliation remain consistent.',409,'PARTIAL_REFUND_NOT_SUPPORTED');
    if(existingReversal&&amount!=null&&Math.abs(Number(amount)-Number(existingReversal.amount))>0.001)
      throw new AppError('A recovery retry must use the original refund amount.',409,'REFUND_AMOUNT_CHANGED');

    const {rows:[settlementEvidence]}=await client.query(
      `SELECT
         (SELECT status FROM commission_records WHERE order_id=$1) AS commission_status,
         EXISTS (
           SELECT 1 FROM transactions
           WHERE reference_id=$1
             AND reference_type IN ('order_vendor_payout','order_rider_payout','order_affiliate_payout')
             AND type='credit'
         ) AS has_settlement_credits,
         (SELECT status FROM platform_earnings WHERE order_id=$1) AS platform_earning_status`,
      [payment.order_id]);
    const settlementAlreadyPaid =
      String(settlementEvidence?.commission_status||'')==='paid' ||
      Boolean(settlementEvidence?.has_settlement_credits) ||
      String(settlementEvidence?.platform_earning_status||'')==='earned';

    const orderStatus=String(customerOrder.status||'');
    const cancelUndispatchedOrder=['pending','accepted','preparing','awaiting_rider'].includes(orderStatus);
    if(['rider_assigned','picked_up','on_the_way'].includes(orderStatus))
      throw new AppError('This order is already assigned to a rider or in transit. Reconcile the delivery or return first; MarketLink has not issued a refund.',409,'REFUND_ORDER_IN_PROGRESS');
    if(!cancelUndispatchedOrder&&!['cancelled','delivered'].includes(orderStatus))
      throw new AppError('This order is not in a supported refund state. Admin must reconcile its delivery status before issuing a refund.',409,'REFUND_ORDER_STATE_UNSUPPORTED');

    if(payment.method!=='cod'&&payment.method!=='wallet'){
      // Provider refunds stay disabled until a durable, idempotent provider-refund
      // operation and webhook/reconciliation contract are implemented. Never
      // issue an external refund before the local reversal plan is committed.
      throw new AppError(
        'External payment-provider refunds are not enabled yet. No provider refund was requested.',
        503,
        'REFUND_PROVIDER_UNAVAILABLE'
      );
    }

    if(existingReversal&&!settlementAlreadyPaid){
      throw new AppError(
        'A refund already has a recovery record, but its original settlement evidence has changed. No customer credit or beneficiary balance change was made. Admin Finance must reconcile the source settlement before retrying.',
        409,
        'REFUND_REVERSAL_SETTLEMENT_EVIDENCE_CHANGED'
      );
    }

    if(settlementAlreadyPaid){
      let reversal=existingReversal;
      if(reversal&&reversal.status!=='recovery_required')
        throw new AppError('This reversal is not in a retryable recovery state.',409,'REFUND_REVERSAL_STATE_INVALID');
      if(!reversal){
        const {rows:[created]}=await client.query(
          `INSERT INTO financial_reversals
            (payment_id,order_id,amount,currency,status,reason,requested_by)
           VALUES($1,$2,$3,'GMD','recovery_required',$4,$5)
           RETURNING *`,
          [paymentId,payment.order_id,refundAmount,String(reason||'Admin refund').trim().slice(0,500),actor.id]);
        reversal=created;
      }
      if(!reversal||!reversal.id)
        throw new AppError('MarketLink could not create the refund recovery record. No wallet was changed.',500,'REFUND_REVERSAL_RECORD_FAILED');

      const markRecoveryRequired=async(code,message,details={})=>{
        await client.query(
          `UPDATE financial_reversals
           SET status='recovery_required',recovery_reason=$1,recovery_details=$2,
               attempt_count=attempt_count+1,updated_at=now()
           WHERE id=$3`,
          [code,JSON.stringify(details),reversal.id]);
        await client.query("UPDATE payments SET refund_status='requested' WHERE id=$1 AND refund_status<>'processed'",[paymentId]);
        await client.query(
          `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,after_data)
           VALUES($1,$2,'financial.refund_recovery_required','financial_reversal',$3,$4)`,
          [actor.id,actor.role||'admin',reversal.id,JSON.stringify({paymentId,orderId:payment.order_id,code,message,details})]);
        return {recoveryRequired:true,message,code};
      };

      const {rows:[orderLedger]}=await client.query(
        `SELECT id,vendor_id,vendor_payout,rider_payout,affiliate_user_id,
                affiliate_commission_amount,platform_net_fee,platform_fee,
                payout_fee_recovery_amount,total
         FROM orders WHERE id=$1 FOR UPDATE`,
        [payment.order_id]);
      const {rows:[commission]}=await client.query(
        'SELECT * FROM commission_records WHERE order_id=$1 FOR UPDATE',[payment.order_id]);
      const {rows:[delivery]}=await client.query(
        'SELECT id,rider_id,status FROM deliveries WHERE order_id=$1 FOR UPDATE',[payment.order_id]);
      const {rows:[platformEarning]}=await client.query(
        'SELECT * FROM platform_earnings WHERE order_id=$1 FOR UPDATE',[payment.order_id]);

      const sameMoney=(a,b)=>Number.isFinite(Number(a))&&Number.isFinite(Number(b))&&Math.abs(Number(a)-Number(b))<=0.01;
      const invalid=[];
      if(!orderLedger||!commission||commission.status!=='paid')invalid.push('COMMISSION_LEDGER_NOT_PAID');
      if(!platformEarning||platformEarning.status!=='earned')invalid.push('PLATFORM_EARNING_NOT_EARNED');
      if(orderLedger&&commission&&(
        String(commission.vendor_id)!==String(orderLedger.vendor_id) ||
        String(commission.affiliate_user_id||'')!==String(orderLedger.affiliate_user_id||'') ||
        !sameMoney(commission.order_total,orderLedger.total) ||
        !sameMoney(commission.vendor_payout,orderLedger.vendor_payout) ||
        !sameMoney(commission.rider_payout,orderLedger.rider_payout) ||
        !sameMoney(commission.affiliate_commission_amount,orderLedger.affiliate_commission_amount) ||
        !sameMoney(commission.platform_net_amount,orderLedger.platform_net_fee) ||
        !sameMoney(commission.commission_amount,orderLedger.platform_fee))){
        invalid.push('COMMISSION_ORDER_AMOUNT_MISMATCH');
      }
      if(orderLedger&&platformEarning&&(
        !sameMoney(platformEarning.commission_amount,orderLedger.platform_net_fee) ||
        !sameMoney(platformEarning.payout_fee_recovery_amount||0,orderLedger.payout_fee_recovery_amount||0))){
        invalid.push('PLATFORM_EARNING_AMOUNT_MISMATCH');
      }
      const vendorAmount=Number(orderLedger?.vendor_payout||0);
      const riderAmount=Number(orderLedger?.rider_payout||0);
      const affiliateAmount=Number(orderLedger?.affiliate_commission_amount||0);
      if([vendorAmount,riderAmount,affiliateAmount,Number(orderLedger?.platform_net_fee||0),
          Number(orderLedger?.payout_fee_recovery_amount||0)].some(value=>!Number.isFinite(value)||value<0))
        invalid.push('SETTLEMENT_AMOUNT_INVALID');
      if(vendorAmount>0&&!orderLedger?.vendor_id)invalid.push('VENDOR_RECIPIENT_MISSING');
      if(riderAmount>0&&(!delivery?.rider_id||delivery.status!=='delivered'))invalid.push('RIDER_RECIPIENT_MISSING');
      if(affiliateAmount>0&&!orderLedger?.affiliate_user_id)invalid.push('AFFILIATE_RECIPIENT_MISSING');

      const refs=['order_vendor_payout','order_rider_payout','order_affiliate_payout'];
      const {rows:originalCredits}=await client.query(
        `SELECT t.id,t.wallet_id,t.amount,t.category,t.reference_type,w.user_id
         FROM transactions t JOIN wallets w ON w.id=t.wallet_id
         WHERE t.reference_id=$1 AND t.type='credit'
           AND t.reference_type=ANY($2::text[])
         ORDER BY t.reference_type,t.id
         FOR UPDATE OF t`,
        [payment.order_id,refs]);
      const expected=[
        {type:'vendor',userId:orderLedger?.vendor_id,amount:vendorAmount,referenceType:'order_vendor_payout',category:'vendor_sale'},
        {type:'rider',userId:delivery?.rider_id,amount:riderAmount,referenceType:'order_rider_payout',category:'delivery_earning'},
        {type:'affiliate',userId:orderLedger?.affiliate_user_id,amount:affiliateAmount,referenceType:'order_affiliate_payout',category:'affiliate_commission'},
      ];
      for(const item of expected){
        const matches=originalCredits.filter(row=>row.reference_type===item.referenceType);
        if(item.amount>0){
          if(matches.length!==1||String(matches[0]?.user_id||'')!==String(item.userId||'')||
             matches[0]?.category!==item.category||!sameMoney(matches[0]?.amount,item.amount))
            invalid.push(item.type.toUpperCase()+'_ORIGINAL_CREDIT_MISMATCH');
        }else if(matches.length!==0)invalid.push(item.type.toUpperCase()+'_UNEXPECTED_CREDIT');
        item.originalTransaction=matches.length===1?matches[0]:null;
      }

      if(riderAmount>0){
        const {rows:riderRows}=await client.query(
          `SELECT id,amount FROM rider_earnings
           WHERE order_id=$1 AND rider_id=$2 AND type='delivery' FOR UPDATE`,
          [payment.order_id,delivery.rider_id]);
        if(riderRows.length!==1||!sameMoney(riderRows[0]?.amount,riderAmount))
          invalid.push('RIDER_EARNING_RECORD_MISMATCH');
      }
      if(invalid.length){
        return markRecoveryRequired(
          'SETTLEMENT_LEDGER_MISMATCH',
          'The original settlement records do not agree. No customer refund or beneficiary debit was issued. Admin Finance must reconcile the source ledger first.',
          {findings:invalid});
      }

      const userIds=[customerOrder.customer_id,...expected.filter(x=>x.amount>0).map(x=>x.userId)];
      const uniqueUserIds=[...new Set(userIds.map(String))];
      const {rows:lockedWallets}=await client.query(
        `SELECT id,user_id,balance,currency FROM wallets
         WHERE user_id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [uniqueUserIds]);
      const walletByUser=new Map(lockedWallets.map(wallet=>[String(wallet.user_id),wallet]));
      const missingWallets=uniqueUserIds.filter(userId=>!walletByUser.has(userId));
      if(missingWallets.length){
        return markRecoveryRequired(
          'BENEFICIARY_WALLET_MISSING',
          'A customer or earnings wallet is missing. No refund or reversal was issued until Admin Finance restores the correct wallet record.',
          {missingUserIds:missingWallets});
      }
      const wrongCurrency=lockedWallets.filter(wallet=>String(wallet.currency||'GMD').toUpperCase()!=='GMD');
      if(wrongCurrency.length){
        return markRecoveryRequired(
          'BENEFICIARY_WALLET_CURRENCY_MISMATCH',
          'A wallet involved in this refund is not denominated in GMD. No balances were changed.',
          {walletIds:wrongCurrency.map(wallet=>wallet.id)});
      }
      const {rows:reservations}=await client.query(
        `SELECT user_id,COALESCE(SUM(COALESCE(wallet_debit_amount,amount)),0) AS reserved
         FROM withdrawals
         WHERE user_id=ANY($1::uuid[]) AND status IN ('initiating','processing','payout_pending')
         GROUP BY user_id`,
        [uniqueUserIds]);
      const reservedByUser=new Map(reservations.map(row=>[String(row.user_id),Number(row.reserved||0)]));

      const earningLines=expected.filter(item=>item.amount>0).map(item=>({
        beneficiaryType:item.type,beneficiaryUserId:item.userId,
        walletId:walletByUser.get(String(item.userId)).id,
        originalTransactionId:item.originalTransaction.id,amount:item.amount,
      }));
      const platformAmount=Number(platformEarning.commission_amount||0)+Number(platformEarning.payout_fee_recovery_amount||0);
      if(platformAmount>0)earningLines.push({
        beneficiaryType:'platform',beneficiaryUserId:null,walletId:null,
        originalTransactionId:null,platformEarningId:platformEarning.id,amount:platformAmount,
      });
      const customerWallet=walletByUser.get(String(customerOrder.customer_id));
      const lineSpecs=[
        ...earningLines,
        {beneficiaryType:'customer',beneficiaryUserId:customerOrder.customer_id,
         walletId:customerWallet.id,originalTransactionId:null,amount:refundAmount},
      ];
      for(const line of lineSpecs){
        await client.query(
          `INSERT INTO financial_reversal_lines
            (reversal_id,beneficiary_type,beneficiary_user_id,wallet_id,
             original_transaction_id,platform_earning_id,amount,currency)
           VALUES($1,$2,$3,$4,$5,$6,$7,'GMD')
           ON CONFLICT(reversal_id,beneficiary_type) DO NOTHING`,
          [reversal.id,line.beneficiaryType,line.beneficiaryUserId,line.walletId,
           line.originalTransactionId,line.platformEarningId||null,line.amount]);
      }
      const {rows:savedLines}=await client.query(
        'SELECT * FROM financial_reversal_lines WHERE reversal_id=$1 FOR UPDATE',[reversal.id]);
      const savedByType=new Map(savedLines.map(line=>[line.beneficiary_type,line]));
      const lineMismatch=lineSpecs.filter(line=>{
        const saved=savedByType.get(line.beneficiaryType);
        return !saved||!sameMoney(saved.amount,line.amount)||
          String(saved.wallet_id||'')!==String(line.walletId||'')||
          String(saved.beneficiary_user_id||'')!==String(line.beneficiaryUserId||'')||
          String(saved.original_transaction_id||'')!==String(line.originalTransactionId||'')||
          String(saved.platform_earning_id||'')!==String(line.platformEarningId||'');
      });
      if(lineMismatch.length||savedLines.length!==lineSpecs.length){
        return markRecoveryRequired('REVERSAL_PLAN_MISMATCH',
          'The saved reversal plan does not match the original payout records. No wallet was changed.',
          {lineTypes:lineMismatch.map(line=>line.beneficiaryType)});
      }

      const requiredByUser=new Map();
      for(const item of earningLines.filter(line=>line.beneficiaryType!=='platform')){
        const userId=String(item.beneficiaryUserId);
        requiredByUser.set(userId,(requiredByUser.get(userId)||0)+item.amount);
      }
      const insufficient=[];
      for(const [userId,required] of requiredByUser){
        const wallet=walletByUser.get(userId);
        const reserved=reservedByUser.get(userId)||0;
        const available=Math.max(0,Number(wallet.balance)-reserved);
        if(available+0.0001<required)insufficient.push({userId,walletId:wallet.id,required,available,reserved});
      }
      if(insufficient.length){
        return markRecoveryRequired(
          'INSUFFICIENT_BENEFICIARY_BALANCE',
          'One or more vendor, rider or affiliate wallets no longer contain enough unreserved funds to reverse this order. No customer refund or beneficiary debit was issued. Recover the outstanding funds, then retry this same Admin refund.',
          {insufficient});
      }

      for(const item of earningLines.filter(line=>line.beneficiaryType!=='platform')){
        const {rows:[debited]}=await client.query(
          `UPDATE wallets SET balance=balance-$1,updated_at=now()
           WHERE id=$2 AND balance >= $1 RETURNING balance`,
          [item.amount,item.walletId]);
        if(!debited)throw new AppError('A beneficiary balance changed during reversal. The refund transaction was rolled back.',409,'REFUND_BALANCE_CHANGED');
        const refType='order_'+item.beneficiaryType+'_reversal';
        const {rows:[reversalTransaction]}=await client.query(
          `INSERT INTO transactions
            (wallet_id,type,category,amount,balance_after,reference_type,reference_id,description)
           VALUES($1,'debit','refund_reversal',$2,$3,$4,$5,$6) RETURNING id`,
          [item.walletId,item.amount,Number(debited.balance),refType,payment.order_id,
           'Compensating reversal of MarketLink '+item.beneficiaryType+' payout for refund '+paymentId]);
        await client.query(
          'UPDATE financial_reversal_lines SET reversal_transaction_id=$1 WHERE id=$2',
          [reversalTransaction.id,savedByType.get(item.beneficiaryType).id]);
        if(item.beneficiaryType==='vendor'){
          await client.query(
            `UPDATE vendors
             SET total_sales=GREATEST(COALESCE(total_sales,0)-1,0),
                 total_revenue=GREATEST(COALESCE(total_revenue,0)-$1,0),updated_at=now()
             WHERE user_id=$2`,
            [item.amount,item.beneficiaryUserId]);
        }else if(item.beneficiaryType==='rider'){
          await client.query(
            `INSERT INTO rider_earnings
              (rider_id,delivery_id,order_id,amount,type,description,paid_at)
             VALUES($1,$2,$3,$4,'deduction',$5,now())`,
            [item.beneficiaryUserId,delivery.id,payment.order_id,item.amount,
             'Compensating reversal of delivery earning for refunded MarketLink order '+paymentId]);
          await client.query(
            `UPDATE riders
             SET total_earnings=GREATEST(COALESCE(total_earnings,0)-$1,0)
             WHERE user_id=$2`,
            [item.amount,item.beneficiaryUserId]);
        }else if(item.beneficiaryType==='affiliate'){
          await client.query(
            `UPDATE affiliates
             SET total_earnings=GREATEST(COALESCE(total_earnings,0)-$1,0),
                 total_orders=GREATEST(COALESCE(total_orders,0)-1,0)
             WHERE user_id=$2`,
            [item.amount,item.beneficiaryUserId]);
        }
      }
      await client.query(
        "UPDATE platform_earnings SET status='reversed',reversed_at=now() WHERE id=$1 AND status='earned'",
        [platformEarning.id]);
      await client.query(
        "UPDATE commission_records SET status='reversed' WHERE id=$1 AND status='paid'",
        [commission.id]);

      const {rows:[creditedCustomer]}=await client.query(
        'UPDATE wallets SET balance=balance+$1,updated_at=now() WHERE id=$2 RETURNING balance',
        [refundAmount,customerWallet.id]);
      if(!creditedCustomer)throw new AppError('The customer DAHA Wallet could not be credited. The reversal was rolled back.',409,'REFUND_CUSTOMER_WALLET_MISSING');
      const {rows:[customerTransaction]}=await client.query(
        `INSERT INTO transactions
          (wallet_id,type,category,amount,balance_after,reference_type,reference_id,description)
         VALUES($1,'credit','refund',$2,$3,'payment_refund_credit',$4,$5) RETURNING id`,
        [customerWallet.id,refundAmount,Number(creditedCustomer.balance),paymentId,
         String(existingReversal?.reason||reason||'Order refund').trim().slice(0,500)]);
      await client.query(
        "UPDATE financial_reversal_lines SET reversal_transaction_id=$1 WHERE reversal_id=$2 AND beneficiary_type='customer'",
        [customerTransaction.id,reversal.id]);
      await client.query("UPDATE orders SET payment_status='refunded' WHERE id=$1",[payment.order_id]);
      const {rows:[updated]}=await client.query(
        "UPDATE payments SET refund_status='processed',refund_amount=$1,status='refunded' WHERE id=$2 RETURNING *",
        [refundAmount,paymentId]);
      await client.query(
        `UPDATE financial_reversals
         SET status='completed',recovery_reason=NULL,recovery_details='{}'::jsonb,
             completed_by=$1,completed_at=now(),updated_at=now()
         WHERE id=$2`,
        [actor.id,reversal.id]);
      await client.query(
        `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
         VALUES($1,'payment_refunded','Refund processed',$2,'payment',$3)`,
        [customerOrder.customer_id,'A refund of D '+refundAmount.toFixed(2)+' has been credited to your DAHA Wallet after the order earnings were reversed.',paymentId]);
      await client.query(
        `INSERT INTO admin_action_logs(actor_id,actor_role,action,entity_type,entity_id,after_data)
         VALUES($1,$2,'payment.refunded','payment',$3,$4)`,
        [actor.id,actor.role||'admin',paymentId,JSON.stringify({
          refundAmount,fullRefund:true,reason:String(existingReversal?.reason||reason||'').trim().slice(0,500),
          reversalId:reversal.id,settledEarningsReversed:earningLines.map(line=>({beneficiaryType:line.beneficiaryType,amount:line.amount}))
        })]);
      return updated;
    }

    if(cancelUndispatchedOrder){
      const {rows:items}=await client.query('SELECT product_id,quantity FROM order_items WHERE order_id=$1',[payment.order_id]);
      for(const item of items){
        const {rows:[restored]}=await client.query(
          'UPDATE inventory SET quantity=quantity+$1 WHERE product_id=$2 AND variant_id IS NULL AND quantity IS NOT NULL RETURNING product_id',
          [item.quantity,item.product_id]);
        if(!restored)throw new AppError('MarketLink could not restore inventory for this refunded order. The refund has been rolled back; Admin must reconcile the stock record first.',409,'REFUND_INVENTORY_RESTORE_FAILED');
      }
      const cancellationReason='Payment refunded by Admin: '+(String(reason||'Customer refund').trim().slice(0,400)||'Customer refund');
      await client.query(
        "UPDATE orders SET payment_status='refunded',status='cancelled',cancellation_reason=$2 WHERE id=$1",
        [payment.order_id,cancellationReason]);
      await client.query(
        "INSERT INTO order_status_history (order_id,status,changed_by,note) VALUES($1,'cancelled',$2,$3)",
        [payment.order_id,actor.id,cancellationReason]);
      await client.query("UPDATE deliveries SET status='cancelled' WHERE order_id=$1 AND status NOT IN ('delivered','cancelled')",[payment.order_id]);
      await client.query(
        "UPDATE riders SET location_sharing_enabled=FALSE,location_sharing_delivery_id=NULL,current_lat=NULL,current_lng=NULL,last_location_at=NULL WHERE location_sharing_delivery_id IN (SELECT id FROM deliveries WHERE order_id=$1)",
        [payment.order_id]);
    }else{
      await client.query("UPDATE orders SET payment_status='refunded' WHERE id=$1",[payment.order_id]);
    }
    const {rows:[wallet]}=await client.query(
      'SELECT id,balance FROM wallets WHERE user_id=$1 FOR UPDATE',[customerOrder.customer_id]);
    if(!wallet)throw new AppError('The customer DAHA Wallet is not available for this refund.',409,'REFUND_WALLET_MISSING');
    const balanceAfter=Number(wallet.balance)+refundAmount;
    await client.query('UPDATE wallets SET balance=$1,updated_at=now() WHERE id=$2',[balanceAfter,wallet.id]);
    await client.query(
      `INSERT INTO transactions (wallet_id,type,category,amount,balance_after,reference_type,reference_id,description)
       VALUES ($1,'credit','refund',$2,$3,'payment',$4,$5)`,
      [wallet.id,refundAmount,balanceAfter,paymentId,String(reason||'Order refund').trim().slice(0,500)||'Order refund']);
    const {rows:[updated]}=await client.query(
      "UPDATE payments SET refund_status='processed',refund_amount=$1,status='refunded' WHERE id=$2 RETURNING *",
      [refundAmount,paymentId]);
    await client.query(
      `INSERT INTO notifications (user_id,type,title,body,reference_type,reference_id)
       VALUES ($1,'payment_refunded','Refund processed',$2,'payment',$3)`,
      [customerOrder.customer_id,'A refund of D '+refundAmount.toFixed(2)+' has been credited to your DAHA Wallet.',paymentId]);
    await client.query(
      `INSERT INTO admin_action_logs (actor_id,actor_role,action,entity_type,entity_id,after_data)
       VALUES ($1,$2,'payment.refunded','payment',$3,$4)`,
      [actor.id,actor.role||'admin',paymentId,JSON.stringify({refundAmount,fullRefund:true,reason:String(reason||'').trim().slice(0,500)})]);
    return updated;
  });
  if(outcome&&outcome.recoveryRequired)throw new AppError(outcome.message,409,'REFUND_RECOVERY_REQUIRED');
  return outcome;
}
async function getHistory(customerId,{page=1,limit=20}){const limit_=Math.min(parseInt(limit)||20,100);const offset=(Math.max(parseInt(page)||1,1)-1)*limit_;const {rows}=await query(`SELECT p.*,o.order_number FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.customer_id=$1 ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,[customerId,limit_,offset]);return rows;}
module.exports={initiatePayment,continuePayment,getPaymentStatus,confirmPayment,listPendingCodPayments,getCodRemittanceInstructions,submitCodCashRemittance,listMyCodCashRemittances,listCodCashRemittances,verifyCodCashRemittance,refund,getHistory,processWebhook,markPaymentConfirmed};