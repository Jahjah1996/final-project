const ROLE_ALIASES = {
  USER: 'CUSTOMER',
  OWNER: 'CUSTOMER',
  TRADESMAN: 'TASKER'
};

function normalizeRole(role) {
  if (!role || typeof role !== 'string') return '';
  const normalized = role.trim().toUpperCase();
  return ROLE_ALIASES[normalized] || normalized;
}

function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map(normalizeRole);

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userRole = normalizeRole(req.user.role);

    if (!userRole || !normalizedAllowed.includes(userRole)) {
      return res.status(403).json({
        error: 'Forbidden',
        details: `Required role: ${normalizedAllowed.join(' or ')}`
      });
    }

    next();
  };
}

module.exports = {
  normalizeRole,
  requireRole
};
