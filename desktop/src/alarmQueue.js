function reconcile(previous, owner, alarms, now, confirmed = []) {
    const state = previous?.owner === owner ? previous : { items: [], pending: [] };
    const pending = state.pending.filter(key => !confirmed.includes(key));
    // Upcoming excludes times already reached. A refresh must never silence a ring or undo a snooze.
    const retained = state.items.filter(item => item.count || item.due <= now);
    const keys = new Set([...pending, ...confirmed, ...retained.map(item => item.key)]);
    const items = [...retained];
    for (const alarm of alarms) {
        const due = Date.parse(alarm.at);
        if (!Number.isFinite(due) || !alarm.options || typeof alarm.key !== 'string' || keys.has(alarm.key)) continue;
        keys.add(alarm.key);
        items.push({ ...alarm, due, count: 0 });
    }
    return { owner, items, pending };
}

function resolveRing(state, key, action, now) {
    const item = state.items.find(item => item.key === key);
    if (!item || item.due > now) return;
    if (action === 'snooze' && item.count < item.options.maxSnoozes) {
        item.count++;
        item.due = now + item.options.snoozeMinutes * 60000;
    } else if (action === 'dismiss') {
        state.items = state.items.filter(other => other !== item);
        state.pending.push(key);
    }
}

module.exports = { reconcile, resolveRing };
