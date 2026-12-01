const { SecurityLog } = require('../models');

async function securityLog(req, res) {
  const { page, limit, event } = req.valid.query;
  const where = event ? { event } : {};
  const { rows, count } = await SecurityLog.findAndCountAll({ where, order: [['id', 'DESC']], limit, offset: (page - 1) * limit });
  res.json({ items: rows, total: count, page, limit });
}

async function securityEvents(req, res) {
  const rows = await SecurityLog.findAll({ attributes: ['event'], group: ['event'], order: [['event', 'ASC']], raw: true });
  res.json({ items: rows.map((r) => r.event) });
}

module.exports = { securityLog, securityEvents };
