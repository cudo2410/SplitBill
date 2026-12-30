import { findAccountById } from '../services/accounts.js';

export async function attachAccount(req, _res, next) {
  try {
    const accountId = req.session?.accountId;
    if (!accountId) {
      req.account = null;
      return next();
    }

    const account = await findAccountById(accountId);
    if (!account) {
      req.session.accountId = null;
      req.account = null;
      return next();
    }

    req.account = account;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req, res, next) {
  if (!req.account) {
    return res.status(401).json({
      error: 'Vui lòng đăng nhập để thực hiện thao tác này.',
    });
  }
  return next();
}
