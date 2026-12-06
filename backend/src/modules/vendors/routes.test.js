jest.mock('../../middleware/auth', () => ({
  authenticate: (req,res,next) => next(),
  optionalAuthenticate: (req,res,next) => next(),
  authorize: (...roles) => {
    const middleware = (req,res,next) => next();
    middleware.allowedRoles = roles;
    return middleware;
  },
}));
jest.mock('../../middleware/validate', () => ({ validate: (req,res,next) => next() }));
jest.mock('./controller', () => new Proxy({}, { get: () => jest.fn() }));

jest.mock('../withdrawals/pinLimiter', () => (req,res,next) => next());
const router=require('./routes');
function rolesFor(router,path,method) {
  const route=router.stack.map(layer=>layer.route).find(item=>item&&item.path===path&&item.methods[method]);
  if(!route) throw new Error('Route not found: '+method.toUpperCase()+' '+path);
  const authLayer=route.stack.find(layer=>Array.isArray(layer.handle.allowedRoles));
  return authLayer&&authLayer.handle.allowedRoles;
}

describe('vendor KYC route permissions',()=>{
  test('only Admin and Super Admin can approve or reject',()=>{
    expect(rolesFor(router,'/:id/approve','post')).toEqual(['admin','super_admin']);
    expect(rolesFor(router,'/:id/reject','post')).toEqual(['admin','super_admin']);
  });
  test('moderators can review applications and request corrections',()=>{
    expect(rolesFor(router,'/admin/applications','get')).toEqual(['admin','super_admin','moderator']);
    expect(rolesFor(router,'/:id/request-correction','post')).toEqual(['admin','super_admin','moderator']);
  });
});
