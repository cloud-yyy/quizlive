const router = require('express').Router();
const Joi = require('joi');
const c = require('../controllers/adminController');
const validate = require('../middleware/validate');
const { authenticate, roleGuard } = require('../middleware/auth');

router.use(authenticate, roleGuard('moderator'));
router.get(
  '/security-log',
  validate({ query: Joi.object({ page: Joi.number().integer().min(1).default(1), limit: Joi.number().integer().min(1).max(100).default(30), event: Joi.string().max(60) }) }),
  c.securityLog,
);
router.get('/security-events', c.securityEvents);

module.exports = router;
