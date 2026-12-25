/** Express 5 já trata promessa rejeitada; isto deixa a intenção explícita nas rotas. */
export const catchAsync = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
