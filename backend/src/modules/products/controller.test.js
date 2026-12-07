jest.mock('./service', () => ({ create: jest.fn() }));
const svc = require('./service');
const ctrl = require('./controller');

describe('product create ownership', () => {
  beforeEach(() => jest.clearAllMocks());

  async function invoke(user, body) {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    const next = jest.fn();
    await ctrl.create({ user, body }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  }

  test('ignores a vendor-supplied vendorId and binds the product to the authenticated vendor', async () => {
    svc.create.mockResolvedValue({ id: 'product-1' });
    await invoke(
      { id: 'vendor-owner-id', roles: ['vendor'] },
      { vendorId: 'another-vendor-id', name: 'Rice', categoryId: 1, price: 100 }
    );
    expect(svc.create).toHaveBeenCalledWith({
      name: 'Rice', categoryId: 1, price: 100, vendorId: 'vendor-owner-id'
    });
  });

  test('allows an Admin to explicitly select the vendor for an administrative listing', async () => {
    svc.create.mockResolvedValue({ id: 'product-2' });
    await invoke(
      { id: 'admin-id', roles: ['admin'] },
      { vendorId: 'selected-vendor-id', name: 'Rice', categoryId: 1, price: 100 }
    );
    expect(svc.create).toHaveBeenCalledWith({
      name: 'Rice', categoryId: 1, price: 100, vendorId: 'selected-vendor-id'
    });
  });
});
