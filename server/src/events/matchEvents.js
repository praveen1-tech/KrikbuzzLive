const { EventEmitter } = require('node:events');

// Central in-process event bus decoupling ball persistence from WS fan-out,
// prediction scoring, and async AI commentary.
const matchEvents = new EventEmitter();
matchEvents.setMaxListeners(50);

module.exports = matchEvents;
