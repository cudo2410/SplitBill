import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { loadTripByCode, requireTripEdit, requireTripOwner } from '../middleware/tripAccess.js';
import {
  listAccountTrips,
  createTrip,
  updateTripPermission,
  updateTripTitle,
  regenerateTripCode,
  saveTripData,
  claimTripMember,
  unclaimTripMember,
  deleteTrip,
  formatTripResponse,
} from '../services/trips.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await listAccountTrips(req.account.account_id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { title, share_permission, member_names, linked_account_ids, manual_members } =
      req.body || {};
    const tripBundle = await createTrip(req.account, {
      title,
      share_permission,
      member_names,
      linked_account_ids,
      manual_members,
    });
    const access = {
      isOwner: true,
      sharePermission: tripBundle.index.share_permission,
      canEdit: true,
      role: 'owner',
    };
    return res.status(201).json({
      ok: true,
      trip: formatTripResponse(tripBundle, access),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/code/:code', loadTripByCode, (req, res) => {
  return res.json({
    trip: formatTripResponse(req.trip, req.tripAccess),
  });
});

router.patch('/code/:code/share', requireAuth, loadTripByCode, requireTripOwner, async (req, res, next) => {
  try {
    const { share_permission } = req.body || {};
    const updated = await updateTripPermission(req.trip, share_permission);
    const access = {
      ...req.tripAccess,
      sharePermission: updated.index.share_permission,
      canEdit: true,
    };
    return res.json({
      ok: true,
      trip_code: updated.index.trip_code,
      share_permission: updated.index.share_permission,
      access,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/code/:code/title', loadTripByCode, requireTripEdit, async (req, res, next) => {
  try {
    const { title } = req.body || {};
    const updated = await updateTripTitle(req.trip, title);
    return res.json({
      ok: true,
      trip: formatTripResponse(updated, req.tripAccess),
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/code/:code/regenerate-code',
  requireAuth,
  loadTripByCode,
  requireTripOwner,
  async (req, res, next) => {
    try {
      const updated = await regenerateTripCode(req.trip);
      return res.json({
        ok: true,
        trip_code: updated.index.trip_code,
        share_permission: updated.index.share_permission,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.put('/code/:code/data', loadTripByCode, requireTripEdit, async (req, res, next) => {
  try {
    const updated = await saveTripData(req.trip, req.body || {});
    return res.json({
      ok: true,
      trip: formatTripResponse(updated, req.tripAccess),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/code/:code/claim', requireAuth, loadTripByCode, async (req, res, next) => {
  try {
    const { member_id } = req.body || {};
    const updated = await claimTripMember(req.trip, req.account, member_id);
    return res.json({
      ok: true,
      trip: formatTripResponse(updated, req.tripAccess),
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/code/:code/claim', requireAuth, loadTripByCode, async (req, res, next) => {
  try {
    const updated = await unclaimTripMember(req.trip, req.account);
    return res.json({
      ok: true,
      trip: formatTripResponse(updated, req.tripAccess),
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/code/:code', requireAuth, loadTripByCode, requireTripOwner, async (req, res, next) => {
  try {
    const result = await deleteTrip(req.trip);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
