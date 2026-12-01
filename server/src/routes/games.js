const router = require('express').Router();
const Joi = require('joi');
const c = require('../controllers/gameController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const s = require('./schemas');

router.get('/pin/:pin', validate({ params: Joi.object({ pin: Joi.string().pattern(/^\d{6}$/).required() }) }), c.publicInfo);
router.post('/', authenticate, validate({ body: Joi.object({ quizId: Joi.number().integer().positive().required() }) }), c.create);
router.get('/:id/results', authenticate, validate({ params: s.idParams }), c.results);
router.get('/:id/export.csv', authenticate, validate({ params: s.idParams }), c.exportCsv);

module.exports = router;
