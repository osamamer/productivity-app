import { CompactPopover } from './CompactPopover';
import {
    Box, Button, ButtonBase, DialogActions, DialogContent,
    DialogContentText, DialogTitle, Divider, Drawer,
    IconButton, List, ListItemButton, Typography,
    useMediaQuery, useTheme,
} from '@mui/material';
import { type Theme } from '@mui/material/styles';
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SvgIconComponent } from '@mui/icons-material';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import AssignmentIcon from '@mui/icons-material/Assignment';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import BarChartIcon from '@mui/icons-material/BarChart';
import SettingsIcon from '@mui/icons-material/Settings';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import PsychologyIcon from '@mui/icons-material/Psychology';
import SelfImprovementRoundedIcon from '@mui/icons-material/SelfImprovementRounded';
import NightlightIcon from '@mui/icons-material/Nightlight';
import LightModeIcon from '@mui/icons-material/LightMode';
import LogoutIcon from '@mui/icons-material/Logout';
import SpaRoundedIcon from '@mui/icons-material/SpaRounded';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { isLocalDesktopMode } from '../services/desktop';
import { hasWellbeing, WELLBEING_TABS } from './wellbeing/wellbeingTabs';
import { subscribeToAppRefresh } from '../services/utils/appRefresh';
import { keepUnchanged } from '../services/utils/keepUnchanged';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import KeyboardDoubleArrowRightRoundedIcon from '@mui/icons-material/KeyboardDoubleArrowRightRounded';
import KeyboardDoubleArrowLeftRoundedIcon from '@mui/icons-material/KeyboardDoubleArrowLeftRounded';
import { SideMenuButton } from './button/SideMenuButton';
import { getMentalStateColor } from './mental-state/mentalStateColors';
import { useAppTheme } from '../hooks/useAppTheme';
import { useUser } from '../hooks/useUser';
import { usePomodoro } from '../hooks/usePomodoro';
import { sideNavSnapshotCache, type TodaySnapshot } from '../services/cache/sideNavSnapshotCache';
import { mentalStateService } from '../services/api/mentalStateService';

const COLLAPSED_WIDTH = 60;
const EXPANDED_WIDTH = 260;
const SIDE_NAV_STORAGE_KEY = 'claritard.sideNav.expanded';
const DRAWER_TRANSITION_MS = 280;
// Lays the drawer out at its expanded width at all times and lets the paper clip it. Animating the
// width of content that reflows (wrapping labels, rows that change size) re-lays out the whole page
// every frame, which is what made the lock and unlock stutter.
const DRAWER_CONTENT_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const iconRailSx = {
    width: COLLAPSED_WIDTH,
    flexShrink: 0,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    '& svg': {
        transition: 'transform 0.16s ease',
    },
};

const navActionSx = {
    minHeight: 44,
    alignItems: 'center',
    px: 0,
    py: 0,
    '&:hover': {
        backgroundColor: 'transparent',
    },
    '&:hover svg': {
        transform: 'scale(1.08)',
    },
    '&.Mui-selected': {
        backgroundColor: 'action.hover',
    },
    '&.Mui-selected:hover': {
        backgroundColor: 'action.hover',
    },
};

const mentalPaths = ['/mental', '/mental-state', '/mental-threads', '/meditation'];

function readInitialOpen(): boolean {
    if (typeof window === 'undefined') return false;

    try {
        return window.localStorage.getItem(SIDE_NAV_STORAGE_KEY) === 'true';
    } catch (error) {
        console.warn('Could not read the navigation preference:', error);
        return false;
    }
}

type SideNavActionProps = {
    Icon: SvgIconComponent;
    text: string;
    onClick: (event: MouseEvent<HTMLElement>) => void;
    selected?: boolean;
    expanded: boolean;
};

function SideNavAction({ Icon, text, onClick, selected = false, expanded }: SideNavActionProps) {
    return (
        <ListItemButton
            selected={selected}
            onClick={onClick}
            title={text}
            aria-label={text}
            sx={navActionSx}
        >
            <Box sx={iconRailSx}>
                <Icon sx={{ fontSize: 20 }} />
            </Box>
            <Typography
                noWrap
                variant="body2"
                sx={{
                    minWidth: 0,
                    flex: 1,
                    textAlign: 'left',
                    opacity: expanded ? 1 : 0,
                    visibility: expanded ? 'visible' : 'hidden',
                    transition: 'opacity 0.18s ease',
                }}
            >
                {text}
            </Typography>
        </ListItemButton>
    );
}

type SideNavSubItemProps = {
    Icon: SvgIconComponent;
    text: string;
    targetPage: string;
    activePaths?: string[];
    onNavigate?: (targetPage: string) => void;
};

function SideNavSubItem({
    Icon,
    text,
    targetPage,
    activePaths = [targetPage],
    onNavigate,
}: SideNavSubItemProps) {
    const navigate = useNavigate();
    const location = useLocation();
    const isActive = activePaths.includes(location.pathname);

    return (
        <ListItemButton
            selected={isActive}
            onClick={() => {
                if (onNavigate) {
                    onNavigate(targetPage);
                } else {
                    navigate(targetPage);
                }
            }}
            sx={{
                minHeight: 38,
                borderRadius: 1,
                px: 1.25,
                gap: 1,
                '&.Mui-selected': {
                    backgroundColor: 'transparent',
                    color: 'primary.main',
                },
                '&.Mui-selected:hover': {
                    backgroundColor: 'transparent',
                },
                '&:hover': {
                    backgroundColor: 'transparent',
                },
            }}
        >
            <Icon sx={{ fontSize: 17, color: isActive ? 'primary.main' : 'text.secondary' }} />
            <Typography noWrap variant="body2" sx={{ fontWeight: isActive ? 600 : 400 }}>
                {text}
            </Typography>
        </ListItemButton>
    );
}

type MetricTone = 'bad' | 'caution' | 'good' | 'goodMuted' | 'neutral';

function getMetricToneStyles(theme: Theme, tone: MetricTone) {
    const accent = tone === 'bad'
        ? theme.palette.error.main
        : tone === 'caution'
            ? theme.palette.warning.main
            : tone === 'good'
                ? theme.palette.success.main
                : tone === 'goodMuted'
                    ? getMentalStateColor('Almost Ready', theme)
                : theme.palette.text.secondary;
    return { accent };
}

function getOpenTaskTone(count: number | null): MetricTone {
    if (count === null) return 'neutral';
    if (count > 6) return 'bad';
    if (count > 3) return 'caution';
    return 'good';
}

function getFocusTone(seconds: number | null): MetricTone {
    if (seconds === null) return 'neutral';
    // Match the displayed one-decimal value so 1.9h rounded to 2.0h is not shown as caution.
    const hours = Number((seconds / 3600).toFixed(1));
    if (hours < 1) return 'bad';
    if (hours < 2) return 'caution';
    return 'good';
}

function getMentalStateTone(state: string | null): MetricTone {
    if (!state) return 'neutral';
    const stateName = state.split(' · ')[0];
    if (stateName === 'Ready' || stateName === 'Engaged') return 'good';
    if (stateName === 'Almost Ready') return 'goodMuted';
    if (stateName === 'Mixed' || stateName === 'Stimulation-Seeking') return 'caution';
    return 'bad';
}

function SnapshotMetric({ value, label, tone }: { value: string; label: string; tone: MetricTone }) {
    const theme = useTheme();
    const styles = getMetricToneStyles(theme, tone);

    return (
        <Box
            sx={{
                minWidth: 0,
                p: 0.5,
            }}
        >
            <Typography
                noWrap
                variant="body2"
                sx={{
                    color: styles.accent,
                    fontWeight: 700,
                }}
            >
                {value}
            </Typography>
            <Typography noWrap variant="caption" color="text.secondary">
                {label}
            </Typography>
        </Box>
    );
}

function TodaySnapshotCard({ snapshot, onNavigate }: { snapshot: TodaySnapshot | null; onNavigate?: (targetPage: string) => void }) {
    const navigate = useNavigate();
    const mentalStateTone = getMentalStateTone(snapshot?.mentalState ?? null);
    const openTaskLabel = snapshot?.openTaskCount === null || snapshot === null
        ? '—'
        : String(snapshot.openTaskCount);
    const focusLabel = snapshot?.focusSeconds === null || snapshot === null
        ? '—'
        : `${(snapshot.focusSeconds / 3600).toFixed(1)}h`;
    const openMentalState = () => {
        if (onNavigate) {
            onNavigate('/mental-state');
        } else {
            navigate('/mental-state');
        }
    };

    return (
        <Box
            sx={{
                display: 'grid',
                gap: 0.75,
            }}
        >
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Today at a glance
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.75 }}>
                <SnapshotMetric
                    value={openTaskLabel}
                    label="Open tasks"
                    tone={getOpenTaskTone(snapshot?.openTaskCount ?? null)}
                />
                <SnapshotMetric
                    value={focusLabel}
                    label="Hours focused"
                    tone={getFocusTone(snapshot?.focusSeconds ?? null)}
                />
                <Box sx={{ gridColumn: '1 / -1', minHeight: 52 }}>
                    {snapshot === null ? (
                        <SnapshotMetric value="Checking" label="Mental state" tone="neutral" />
                    ) : snapshot.mentalState ? (
                        <ButtonBase
                            aria-label={`View mental state: ${snapshot.mentalState}`}
                            onClick={openMentalState}
                            sx={{ display: 'block', width: '100%', minHeight: 52, textAlign: 'inherit', borderRadius: 1 }}
                        >
                            <SnapshotMetric value={snapshot.mentalState} label="Mental state" tone={mentalStateTone} />
                        </ButtonBase>
                    ) : (
                        <Box>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                Mental state
                            </Typography>
                            <Button
                                size="small"
                                onClick={openMentalState}
                                sx={{ minWidth: 0, px: 0, py: 0, justifyContent: 'flex-start' }}
                            >
                                Check in now
                            </Button>
                        </Box>
                    )}
                </Box>
            </Box>
        </Box>
    );
}

function DrawerExpandable({ open, children }: { open: boolean; children: ReactNode }) {
    return (
        <Box
            aria-hidden={!open}
            sx={{
                display: 'grid',
                gridTemplateRows: open ? '1fr' : '0fr',
                opacity: open ? 1 : 0,
                overflow: 'hidden',
                pointerEvents: open ? 'auto' : 'none',
                transition: `grid-template-rows ${DRAWER_TRANSITION_MS}ms cubic-bezier(0.4, 0, 0.2, 1), opacity ${DRAWER_TRANSITION_MS}ms ease`,
                visibility: open ? 'visible' : 'hidden',
                '& > .SideNav-expandable-content': {
                    minHeight: 0,
                    overflow: 'hidden',
                },
            }}
        >
            <Box className="SideNav-expandable-content">{children}</Box>
        </Box>
    );
}

export function SideNav() {
    const { darkMode, toggleTheme } = useAppTheme();
    const { user, logout } = useUser();
    const { activePomodoro } = usePomodoro();
    const navigate = useNavigate();
    const location = useLocation();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const activityTimer = useActivityTimer();
    const [open, setOpen] = useState(readInitialOpen);
    const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
    const [logoutAnchorPosition, setLogoutAnchorPosition] = useState<{ top: number; left: number } | null>(null);
    const [todaySnapshot, setTodaySnapshot] = useState<TodaySnapshot | null>(
        () => sideNavSnapshotCache.getCached() ?? null,
    );
    const previousOpenRef = useRef(open);

    useEffect(() => {
        try {
            window.localStorage.setItem(SIDE_NAV_STORAGE_KEY, String(open));
        } catch (error) {
            console.warn('Could not save the navigation preference:', error);
        }
    }, [open]);

    useEffect(() => {
        let cancelled = false;

        const loadTodaySnapshot = async () => {
            const cachedSnapshot = sideNavSnapshotCache.getCached();
            if (cachedSnapshot) setTodaySnapshot(cachedSnapshot);

            const snapshot = await sideNavSnapshotCache.get();
            if (!cancelled) setTodaySnapshot(sideNavSnapshotCache.getCached() ?? snapshot);
        };

        void loadTodaySnapshot();
        // `get` would answer from its day-long cache, so the heartbeat forces a refetch.
        const unsubscribe = subscribeToAppRefresh(() => {
            void sideNavSnapshotCache.refresh()
                .catch(error => console.error('Failed to refresh the drawer summary:', error));
        });

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);

    useEffect(() => sideNavSnapshotCache.subscribe(next => setTodaySnapshot(current => (current ? keepUnchanged(current, next) : next))), []);

    useEffect(() => {
        const wasOpen = previousOpenRef.current;
        previousOpenRef.current = open;
        if (!open || wasOpen) return;

        const snapshot = sideNavSnapshotCache.getCached();
        const hasMissingData = !snapshot
            || snapshot.openTaskCount === null
            || snapshot.focusSeconds === null
            || !mentalStateService.getCachedHistory(40);
        if (!hasMissingData) return;

        void sideNavSnapshotCache.refresh(true)
            .then(setTodaySnapshot)
            .catch(error => console.error('Failed to refresh the drawer summary after expanding:', error));
    }, [open]);

    useEffect(() => {
        const refreshOnFocus = () => {
            void sideNavSnapshotCache.refresh().catch(error => {
                console.error('Failed to refresh the drawer summary:', error);
            });
        };
        window.addEventListener('focus', refreshOnFocus);
        return () => window.removeEventListener('focus', refreshOnFocus);
    }, []);

    const closeDrawer = useCallback(() => {
        setOpen(false);
    }, []);

    const navigateFromDrawer = useCallback((targetPage: string) => {
        closeDrawer();
        if (location.pathname !== targetPage) navigate(targetPage);
    }, [closeDrawer, location.pathname, navigate]);

    const drawerWidth = isMobile ? EXPANDED_WIDTH : (open ? EXPANDED_WIDTH : COLLAPSED_WIDTH);
    const drawerTransition = `width ${DRAWER_TRANSITION_MS}ms ${DRAWER_CONTENT_EASING}`;
    const pomodoroGreen = theme.palette.mode === 'dark' ? '#9BC5A3' : '#7EA88A';
    const pomodoroIsFocusRunning = Boolean(
        activePomodoro?.active
        && activePomodoro.sessionActive
        && activePomodoro.sessionRunning
        && (!activePomodoro.phase || activePomodoro.phase === 'FOCUS'),
    );
    const pomodoroLabel = !activePomodoro
        ? ''
        : pomodoroIsFocusRunning
            ? 'Focused'
            : activePomodoro.phase === 'BREAK' || activePomodoro.phase === 'WAITING_FOR_BREAK'
                ? 'On break'
                : 'Paused';
    const pomodoroIndicator = activePomodoro
        ? {
            color: pomodoroIsFocusRunning ? 'primary.main' : pomodoroGreen,
            label: pomodoroLabel,
            description: `Pomodoro ${pomodoroLabel.toLowerCase()}`,
        }
        : undefined;

    const activityTimerIndicator = activityTimer.current
        ? { color: activityTimer.current.paused ? theme.palette.text.secondary : theme.palette.primary.main, description: activityTimer.current.title }
        : undefined;

    return (
        <>
            {isMobile && !open && (
                <IconButton
                    onClick={() => setOpen(true)}
                    aria-label="Open navigation"
                    sx={{
                        position: 'fixed',
                        top: 10,
                        left: 10,
                        zIndex: theme.zIndex.drawer + 1,
                        backgroundColor: 'background.paper',
                        boxShadow: 2,
                        '&:hover': { backgroundColor: 'background.paper' },
                    }}
                >
                    <MenuRoundedIcon />
                </IconButton>
            )}

            <Drawer
                variant={isMobile ? 'temporary' : 'permanent'}
                anchor="left"
                open={isMobile ? open : true}
                onClose={() => setOpen(false)}
                ModalProps={{ keepMounted: true }}
                sx={{
                    width: isMobile ? 0 : drawerWidth,
                    flexShrink: 0,
                    transition: drawerTransition,
                    '& .MuiDrawer-paper': {
                        width: drawerWidth,
                        overflowX: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        boxSizing: 'border-box',
                        transition: drawerTransition,
                        pt: 0,
                    },
                }}
            >
                <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: EXPANDED_WIDTH, flexShrink: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 56 }}>
                        <Box sx={{ width: COLLAPSED_WIDTH, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                            <IconButton
                                onClick={() => setOpen((current) => !current)}
                                size="small"
                                title={open ? 'Collapse navigation' : 'Expand navigation'}
                                aria-label={open ? 'Collapse navigation' : 'Expand navigation'}
                                sx={{ p: 0.75 }}
                            >
                                {open
                                    ? <KeyboardDoubleArrowLeftRoundedIcon sx={{ fontSize: 20 }} />
                                    : <KeyboardDoubleArrowRightRoundedIcon sx={{ fontSize: 20 }} />}
                            </IconButton>
                        </Box>
                        <Typography
                            noWrap
                            sx={{
                                fontWeight: 700,
                                letterSpacing: '-0.01em',
                                opacity: open ? 1 : 0,
                                visibility: open ? 'visible' : 'hidden',
                                transition: `opacity ${DRAWER_TRANSITION_MS}ms ease`,
                            }}
                        >
                            Claritard
                        </Typography>
                    </Box>

                    <Box
                        sx={{
                            flex: 1,
                            minHeight: 0,
                            overflowY: 'auto',
                            scrollbarWidth: 'none',
                            '&::-webkit-scrollbar': { display: 'none' },
                        }}
                    >
                        <List sx={{ width: '100%', py: 0 }}>
                            <SideMenuButton
                                Icon={DashboardRoundedIcon}
                                text="Home"
                                targetPage="/"
                                expanded={open}
                                activeIndicator={pomodoroIndicator ?? activityTimerIndicator}
                                onNavigate={navigateFromDrawer}
                            />
                            <DrawerExpandable open={open}>
                                <Box
                                    sx={{
                                        ml: 1.5,
                                        mr: 1.5,
                                        mb: 1,
                                        pl: 1,
                                        borderLeft: 2,
                                        borderColor: location.pathname === '/' ? 'primary.main' : 'divider',
                                        borderRadius: '0 10px 10px 0',
                                    }}
                                >
                                    <TodaySnapshotCard snapshot={todaySnapshot} onNavigate={navigateFromDrawer} />
                                </Box>
                            </DrawerExpandable>
                            <SideMenuButton
                                Icon={AssignmentIcon}
                                text="Tasks"
                                targetPage="/tasks"
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            <SideMenuButton
                                Icon={AltRouteRoundedIcon}
                                text="Paths"
                                targetPage="/paths"
                                activePaths={location.pathname.startsWith('/paths') ? [location.pathname] : ['/paths']}
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            <SideMenuButton
                                Icon={PsychologyIcon}
                                text="Mental"
                                targetPage="/mental"
                                activePaths={mentalPaths}
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            <DrawerExpandable open={open}>
                                <Box
                                    sx={{
                                    ml: 3.5,
                                    mr: 1.5,
                                    mb: 1,
                                    pl: 1,
                                    borderLeft: 2,
                                    borderColor: mentalPaths.includes(location.pathname) ? 'primary.main' : 'divider',
                                    borderRadius: '0 10px 10px 0',
                                }}
                                >
                                    <List disablePadding>
                                        <SideNavSubItem
                                            Icon={PsychologyIcon}
                                            text="State"
                                            targetPage="/mental-state"
                                            activePaths={['/mental-state']}
                                            onNavigate={navigateFromDrawer}
                                        />
                                        <SideNavSubItem
                                            Icon={AssignmentIcon}
                                            text="Threads"
                                            targetPage="/mental-threads"
                                            activePaths={['/mental-threads']}
                                            onNavigate={navigateFromDrawer}
                                        />
                                        <SideNavSubItem
                                            Icon={SelfImprovementRoundedIcon}
                                            text="Meditation"
                                            targetPage="/meditation"
                                            activePaths={['/meditation']}
                                            onNavigate={navigateFromDrawer}
                                        />
                                    </List>
                                </Box>
                            </DrawerExpandable>
                            <SideMenuButton
                                Icon={EditNoteRoundedIcon}
                                text="Notes"
                                targetPage="/notes"
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            <SideMenuButton
                                Icon={CalendarMonthIcon}
                                text="Calendar"
                                targetPage="/calendar"
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            <SideMenuButton
                                Icon={BarChartIcon}
                                text="Statistics"
                                targetPage="/stats"
                                expanded={open}
                                onNavigate={navigateFromDrawer}
                            />
                            {hasWellbeing && (
                                <SideMenuButton
                                    Icon={SpaRoundedIcon}
                                    text="Digital wellbeing"
                                    targetPage="/wellbeing"
                                    activePaths={['/wellbeing', ...WELLBEING_TABS.map(tab => tab.path)]}
                                    expanded={open}
                                    onNavigate={navigateFromDrawer}
                                />
                            )}
                        </List>
                    </Box>

                    <Divider />
                    <Box sx={{ width: '100%', pb: 1 }}>
                        <SideNavAction
                            Icon={darkMode ? LightModeIcon : NightlightIcon}
                            text={darkMode ? 'Light mode' : 'Dark mode'}
                            expanded={open}
                            onClick={toggleTheme}
                        />
                        <SideNavAction
                            Icon={SettingsIcon}
                            text="Settings"
                            expanded={open}
                            selected={location.pathname === '/settings'}
                            onClick={() => {
                                navigateFromDrawer('/settings');
                            }}
                        />
                        {user && !isLocalDesktopMode && (
                            <SideNavAction
                                Icon={LogoutIcon}
                                text="Log out"
                                expanded={open}
                                onClick={event => {
                                    const bounds = event.currentTarget.getBoundingClientRect();
                                    setLogoutAnchorPosition({ top: bounds.bottom, left: bounds.left });
                                    setLogoutDialogOpen(true);
                                }}
                            />
                        )}
                    </Box>
                </Box>
            </Drawer>

            <CompactPopover
                open={logoutDialogOpen}
                onClose={() => setLogoutDialogOpen(false)}
                anchorPosition={logoutAnchorPosition ?? undefined}
                maxWidth="xs"
            >
                <DialogTitle>Log out?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        You will be signed out of the app and returned to the login screen.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setLogoutDialogOpen(false)}>Cancel</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setLogoutDialogOpen(false);
                            logout();
                        }}
                    >
                        Log out
                    </Button>
                </DialogActions>
            </CompactPopover>
        </>
    );
}
