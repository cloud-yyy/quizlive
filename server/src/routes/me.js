const router = require('express').Router();
const c = require('../controllers/gameController');
const { authenticate } = require('../middleware/auth');

router.get('/history', authenticate, c.history);

module.exports = router;
