import type { HomeMode } from './homeMode';

export type GreetingContext = {
    now: Date;
    firstName: string;
    mode: HomeMode;
    /** Open tasks left today; undefined while tasks are still loading. */
    tasksLeft?: number;
    /** Every task of today is done (and there was at least one). */
    allDone?: boolean;
    overdue?: number;
    focusRunning?: boolean;
    /** An activity timer is running (leisure). */
    timerRunning?: boolean;
    /** The protected evening has started (Settings → Evening). */
    eveningStarted?: boolean;
    /** Home was first opened today only a little while ago. */
    firstOpenToday?: boolean;
};

export type GreetingSituation =
    | 'lateNight' | 'focus' | 'evening' | 'allDone' | 'oneLeft' | 'welcome' | 'weekend' | 'gentle'
    | 'leisureTimer' | 'leisure' | 'earlyMorning' | 'morning' | 'afternoon' | 'lateDay';

// `{,name}` becomes ", Sam" (or nothing without a name); `{weekday}` the day's name.
const VARIANTS: Record<GreetingSituation, readonly string[]> = {
    lateNight: ['Still up{,name}?', 'Night owl hours{,name}.', 'The quiet hours{,name}.', 'It’s late{,name}. Go gently.'],
    focus: ['In the zone{,name}.', 'Deep work mode{,name}.', 'Heads down{,name}. You’ve got this.'],
    evening: ['Your evening{,name}.', 'The evening is yours{,name}.', 'Off the clock{,name}.'],
    allDone: ['All done{,name}. Lovely.', 'Clear list{,name}. Well done.', 'That’s everything{,name}.', 'Nothing left today{,name}.'],
    oneLeft: ['Just one to go{,name}.', 'One left{,name}. Nearly there.', 'Last one{,name}.'],
    welcome: ['Hello{,name}. Nice to see you.', 'There you are{,name}.', 'Hi{,name}. A new day’s here.'],
    weekend: ['Happy {weekday}{,name}.', 'Easy {weekday}{,name}.', 'A slow {weekday}{,name}?'],
    gentle: ['One step at a time{,name}.', 'Gently does it{,name}.', 'A little at a time{,name}.'],
    leisureTimer: ['Enjoy it{,name}.', 'Having fun{,name}?', 'Time well spent{,name}.'],
    leisure: ['Time for you{,name}.', 'Play time{,name}.', 'Rest counts too{,name}.', 'Enjoy yourself{,name}.'],
    earlyMorning: ['Early start{,name}.', 'Up with the birds{,name}.', 'Good morning{,name}.'],
    morning: ['Good morning{,name}.', 'Morning{,name}. Fresh page.', 'Morning{,name}. Coffee first?'],
    afternoon: ['Good afternoon{,name}.', 'Afternoon{,name}. Steady does it.', 'Afternoon{,name}. Water break?'],
    lateDay: ['Good evening{,name}.', 'Evening{,name}. Nearly there.', 'Evening{,name}. Wind down soon?'],
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function timeOfDay(hour: number): GreetingSituation {
    if (hour < 8) return 'earlyMorning';
    if (hour < 12) return 'morning';
    if (hour < 17) return 'afternoon';
    return 'lateDay';
}

/** What the greeting speaks to, most particular first. */
export function greetingSituation(context: GreetingContext): GreetingSituation {
    const hour = context.now.getHours();
    const daytime = hour >= 8 && hour < 17;
    const weekend = context.now.getDay() === 0 || context.now.getDay() === 6;
    if (hour < 5) return 'lateNight';
    if (context.eveningStarted) return 'evening';
    if (context.mode === 'leisure') {
        if (context.timerRunning) return 'leisureTimer';
        if (context.firstOpenToday && hour < 12) return 'welcome';
        if (weekend && daytime) return 'weekend';
        return 'leisure';
    }
    if (context.focusRunning) return 'focus';
    if (context.allDone) return 'allDone';
    if (context.tasksLeft === 1) return 'oneLeft';
    if (context.firstOpenToday && hour < 12) return 'welcome';
    if (weekend && daytime) return 'weekend';
    if ((context.overdue ?? 0) > 0) return 'gentle';
    return timeOfDay(hour);
}

function dayKey(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function hash(text: string): number {
    let value = 0;
    for (let index = 0; index < text.length; index += 1) value = (value * 31 + text.charCodeAt(index)) >>> 0;
    return value;
}

/**
 * Home's one-line greeting, chosen from the context. The same day and situation always give the same
 * line, so it does not change on re-render; a new day or situation may pick another.
 */
export function homeGreeting(context: GreetingContext): string {
    const situation = greetingSituation(context);
    const variants = VARIANTS[situation];
    const template = variants[hash(`${dayKey(context.now)}:${situation}`) % variants.length];
    return template
        .replace('{,name}', context.firstName ? `, ${context.firstName}` : '')
        .replace('{weekday}', WEEKDAYS[context.now.getDay()]);
}

export const GREETING_VARIANTS = VARIANTS;
