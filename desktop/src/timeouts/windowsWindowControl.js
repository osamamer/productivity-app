const { observe, subscribe, currentSample, act } = require('../platform/windows');
const { isShowing, isFocused } = require('./core/windows');

class WindowsWindowControl {
    constructor({ onChange }) {
        this.onChange = onChange;
    }

    get available() {
        return currentSample() !== null;
    }

    async start() {
        try {
            await observe();
            this.unsubscribe = subscribe(this.onChange);
        } catch (error) {
            console.error('Windows window monitoring could not start:', error);
        }
    }

    async stop() {
        this.unsubscribe?.();
    }

    isShowing(target, processes) {
        return isShowing(currentSample()?.windows, target, processes);
    }

    isFocused(target, processes) {
        return isFocused(currentSample()?.windows, target, processes);
    }

    appIsShowing(target, processes) {
        return this.isShowing(target, processes);
    }

    async minimize(_target, processes) {
        try {
            return await act('Minimize', processes);
        } catch (error) {
            console.error('Could not minimize Windows app:', error);
            return false;
        }
    }
}

module.exports = { WindowsWindowControl };
