// ============================================================
// PixelMatch - Domain Event Bus (T5.6)
// Publishes and logs domain events for bookings, team invitations,
// status changes, and notifications.
// ============================================================

const { EventEmitter } = require("node:events");

class DomainEventBus extends EventEmitter {
    constructor() {
        super();
        this.eventHistory = [];
        this.maxHistory = 1000;
    }

    publish(eventName, payload = {}) {
        const eventRecord = {
            id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
            event: eventName,
            timestamp: new Date(),
            payload,
        };

        this.eventHistory.push(eventRecord);
        if (this.eventHistory.length > this.maxHistory) {
            this.eventHistory.shift();
        }

        // Emit for local listeners
        this.emit(eventName, eventRecord);
        this.emit("*", eventRecord);

        return eventRecord;
    }

    getHistory(filterEvent = null) {
        if (!filterEvent) return [...this.eventHistory];
        return this.eventHistory.filter((e) => e.event === filterEvent);
    }

    clearHistory() {
        this.eventHistory = [];
    }
}

const eventBus = new DomainEventBus();

module.exports = eventBus;
