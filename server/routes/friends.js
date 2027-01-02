import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  getFriendsOverview,
  lookupAccountByEmail,
  addFriend,
  updateFriend,
  deleteFriend,
  createGroup,
  updateGroup,
  deleteGroup,
} from '../services/friends.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const overview = await getFriendsOverview(req.account);
    return res.json(overview);
  } catch (err) {
    return next(err);
  }
});

router.get('/lookup', async (req, res, next) => {
  try {
    const result = await lookupAccountByEmail(req.account.account_id, req.query.email);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const overview = await addFriend(req.account, req.body || {});
    return res.status(201).json(overview);
  } catch (err) {
    return next(err);
  }
});

router.put('/:friendId', async (req, res, next) => {
  try {
    const overview = await updateFriend(req.account, req.params.friendId, req.body || {});
    return res.json(overview);
  } catch (err) {
    return next(err);
  }
});

router.delete('/:friendId', async (req, res, next) => {
  try {
    const overview = await deleteFriend(req.account, req.params.friendId);
    return res.json(overview);
  } catch (err) {
    return next(err);
  }
});

router.post('/groups', async (req, res, next) => {
  try {
    const overview = await createGroup(req.account, req.body || {});
    return res.status(201).json(overview);
  } catch (err) {
    return next(err);
  }
});

router.put('/groups/:groupId', async (req, res, next) => {
  try {
    const overview = await updateGroup(req.account, req.params.groupId, req.body || {});
    return res.json(overview);
  } catch (err) {
    return next(err);
  }
});

router.delete('/groups/:groupId', async (req, res, next) => {
  try {
    const overview = await deleteGroup(req.account, req.params.groupId);
    return res.json(overview);
  } catch (err) {
    return next(err);
  }
});

export default router;
