import { CompactPopover } from '../CompactPopover';
import { useEffect, useRef, useState } from 'react';
import {
    Alert, Box, Button, Chip, DialogActions,
    DialogContent, DialogTitle, Divider, Fade,
    List, ListItem, ListItemIcon, ListItemText,
    Menu, MenuItem, Paper, Popover,
    Stack, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import ViewDayIcon from '@mui/icons-material/ViewDay';
import { alpha, useTheme } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import { DayTemplate } from '../../types/DayTemplate';

export const DAY_TEMPLATE_DRAG_TYPE = 'application/x-claritard-day-template';

type Props = {
    templates: DayTemplate[];
    applyingTemplateId?: string | null;
    error?: string | null;
    onCreate: (anchorPosition: { top: number; left: number }) => void;
    onEdit: (template: DayTemplate, anchorPosition: { top: number; left: number }) => void;
    onDelete: (templateId: string) => Promise<void>;
    onDragStart: () => void;
    onPreview: (anchorEl: HTMLElement, template: DayTemplate) => void;
};

export function DayTemplatePanel({
    templates,
    applyingTemplateId = null,
    error,
    onCreate,
    onEdit,
    onDelete,
    onDragStart,
    onPreview,
}: Props) {
    const theme = useTheme();
    const [templateContextMenu, setTemplateContextMenu] = useState<{
        template: DayTemplate;
        mouseX: number;
        mouseY: number;
    } | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<DayTemplate | null>(null);
    const [deleteAnchorPosition, setDeleteAnchorPosition] = useState<{ top: number; left: number } | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const suppressClickRef = useRef(false);
    const resetClickSuppressionTimeoutRef = useRef<number | null>(null);
    useEffect(() => () => {
        if (resetClickSuppressionTimeoutRef.current !== null) {
            window.clearTimeout(resetClickSuppressionTimeoutRef.current);
        }
    }, []);

    const openTemplateContextMenu = (event: React.MouseEvent<HTMLElement>, template: DayTemplate) => {
        event.preventDefault();
        event.stopPropagation();
        setTemplateContextMenu({ template, mouseX: event.clientX + 2, mouseY: event.clientY + 2 });
    };

    const closeTemplateContextMenu = () => {
        setTemplateContextMenu(null);
    };

    const requestTemplateDelete = () => {
        if (!templateContextMenu) return;
        setDeleteTarget(templateContextMenu.template);
        setDeleteAnchorPosition({ top: templateContextMenu.mouseY, left: templateContextMenu.mouseX });
        setDeleteError(null);
        closeTemplateContextMenu();
    };

    const confirmTemplateDelete = async () => {
        if (!deleteTarget) return;

        setDeleting(true);
        setDeleteError(null);
        try {
            await onDelete(deleteTarget.id);
            setDeleteTarget(null);
        } catch (error) {
            setDeleteError(error instanceof Error ? error.message : 'Unable to delete the day template.');
        } finally {
            setDeleting(false);
        }
    };

    const handleTemplateClick = (event: React.MouseEvent<HTMLElement>, template: DayTemplate) => {
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
        }
        onPreview(event.currentTarget, template);
    };

    const handleTemplateDragStart = (event: React.DragEvent<HTMLElement>, template: DayTemplate) => {
        suppressClickRef.current = true;
        if (resetClickSuppressionTimeoutRef.current !== null) {
            window.clearTimeout(resetClickSuppressionTimeoutRef.current);
        }
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData(DAY_TEMPLATE_DRAG_TYPE, template.id);
        onDragStart();
    };

    const handleTemplateDragEnd = () => {
        resetClickSuppressionTimeoutRef.current = window.setTimeout(() => {
            suppressClickRef.current = false;
            resetClickSuppressionTimeoutRef.current = null;
        }, 150);
    };

    const handleTemplateKeyDown = (event: React.KeyboardEvent<HTMLElement>, template: DayTemplate) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onPreview(event.currentTarget, template);
    };

    return (
        <Paper
            variant="outlined"
            sx={{
                p: 1.25,
                mb: 1.25,
                backgroundColor: 'background.default',
            }}
        >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems={{ xs: 'stretch', sm: 'center' }}>
                <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: { sm: 190 } }}>
                    <ViewDayIcon color="primary" fontSize="small" />
                    <Typography variant="subtitle2">Day templates</Typography>
                </Stack>

                <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ flex: 1, minWidth: 0 }}>
                    {templates.map(template => (
                        <Paper
                            key={template.id}
                            component="div"
                            draggable={applyingTemplateId === null}
                            role="button"
                            tabIndex={0}
                            aria-haspopup="dialog"
                            aria-label={`${template.name}. View contents or drag to apply.`}
                            onClick={event => handleTemplateClick(event, template)}
                            onContextMenu={event => openTemplateContextMenu(event, template)}
                            onKeyDown={event => handleTemplateKeyDown(event, template)}
                            onDragStart={event => handleTemplateDragStart(event, template)}
                            onDragEnd={handleTemplateDragEnd}
                            elevation={2}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                px: 1.25,
                                py: 0.75,
                                maxWidth: 230,
                                borderRadius: 2,
                                border: `1px solid ${alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.35 : 0.16)}`,
                                backgroundColor: alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.18 : 0.07),
                                cursor: applyingTemplateId === null ? 'grab' : 'default',
                                opacity: applyingTemplateId !== null && applyingTemplateId !== template.id ? 0.55 : 1,
                                userSelect: 'none',
                                transition: 'transform 160ms ease, box-shadow 160ms ease, background-color 160ms ease',
                                '&:hover': {
                                    transform: 'translateY(-1px)',
                                    boxShadow: theme.shadows[4],
                                    backgroundColor: alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.25 : 0.12),
                                },
                                '&:focus-visible': {
                                    outline: `2px solid ${theme.palette.primary.main}`,
                                    outlineOffset: 2,
                                },
                                '&:active': {
                                    cursor: 'grabbing',
                                    transform: 'translateY(0)',
                                },
                            }}
                            title={`View ${template.name} contents or drag to apply`}
                        >
                            <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" noWrap>{template.name}</Typography>
                                <Typography variant="caption" color="text.secondary" noWrap>
                                    {template.events.length} event{template.events.length === 1 ? '' : 's'} · {template.tasks.length} task{template.tasks.length === 1 ? '' : 's'}
                                </Typography>
                            </Box>
                        </Paper>
                    ))}
                    {templates.length === 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 0.6 }}>
                            Save a day below as your first reusable template.
                        </Typography>
                    )}
                </Stack>

                <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={event => onCreate({ top: event.clientY, left: event.clientX })}
                    sx={{ flexShrink: 0 }}
                >
                    New template
                </Button>
            </Stack>
            {error && (
                <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.75 }}>
                    {error}
                </Typography>
            )}

            <Menu
                open={Boolean(templateContextMenu)}
                onClose={closeTemplateContextMenu}
                anchorReference="anchorPosition"
                anchorPosition={templateContextMenu
                    ? { top: templateContextMenu.mouseY, left: templateContextMenu.mouseX }
                    : undefined}
                MenuListProps={{ dense: true }}
            >
                <MenuItem onClick={() => {
                    if (templateContextMenu) {
                        onEdit(templateContextMenu.template, {
                            top: templateContextMenu.mouseY,
                            left: templateContextMenu.mouseX,
                        });
                    }
                    closeTemplateContextMenu();
                }}>
                    <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>
                    <ListItemText>Edit template</ListItemText>
                </MenuItem>
                <MenuItem onClick={requestTemplateDelete} sx={{ color: 'error.main' }}>
                    <ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlineRoundedIcon fontSize="small" /></ListItemIcon>
                    <ListItemText>Delete template</ListItemText>
                </MenuItem>
            </Menu>

            <CompactPopover
                open={Boolean(deleteTarget)}
                onClose={() => { if (!deleting) setDeleteTarget(null); }}
                anchorPosition={deleteAnchorPosition ?? undefined}
                fullWidth
                maxWidth="xs"
                compactConfirmation
            >
                <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary">
                        This only removes the reusable template. Events and tasks already created from it will stay on your calendar.
                    </Typography>
                    {deleteError && <Alert severity="error" sx={{ mt: 2 }}>{deleteError}</Alert>}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
                    <Button color="error" onClick={() => void confirmTemplateDelete()} disabled={deleting}>
                        {deleting ? 'Deleting…' : 'Delete'}
                    </Button>
                </DialogActions>
            </CompactPopover>
        </Paper>
    );
}

export function DayTemplatePreviewPopover({
    template,
    anchorEl,
    onClose,
    applyDays,
    applying = false,
    onApplyToDays,
}: {
    template: DayTemplate | null;
    anchorEl: HTMLElement | null;
    onClose: () => void;
    /** Days (yyyy-MM-dd) the template can be applied to from here, such as the week on screen. */
    applyDays?: string[];
    applying?: boolean;
    onApplyToDays?: (template: DayTemplate, dates: string[]) => void;
}) {
    return (
        <Popover
            open={Boolean(anchorEl && template)}
            anchorEl={anchorEl}
            onClose={onClose}
            TransitionComponent={Fade}
            transitionDuration={{ enter: 180, exit: 140 }}
            aria-labelledby="day-template-details-title"
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
            slotProps={{
                paper: {
                    sx: {
                        p: 2,
                        width: { xs: 'calc(100vw - 32px)', sm: 320 },
                        maxWidth: 320,
                        maxHeight: 'min(70vh, 420px)',
                        overflowY: 'auto',
                        borderRadius: 2.5,
                    },
                },
            }}
        >
            {template && (
                <Stack spacing={0.75}>
                    <Box>
                        <Typography id="day-template-details-title" variant="subtitle1" fontWeight={600}>
                            {template.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {template.events.length} event{template.events.length === 1 ? '' : 's'} · {template.tasks.length} task{template.tasks.length === 1 ? '' : 's'}
                        </Typography>
                    </Box>

                    {template.events.length > 0 && (
                        <TemplateContentSection icon={<EventNoteOutlinedIcon fontSize="small" />} title="Events">
                            {template.events.map(event => (
                                <ListItem key={event.id} disableGutters sx={{ display: 'block', py: 0.35 }}>
                                    <Typography variant="body2" noWrap>{event.title}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {event.allDay ? 'All day' : formatTemplateTimeRange(event.startTime, event.endTime)}
                                    </Typography>
                                </ListItem>
                            ))}
                        </TemplateContentSection>
                    )}

                    {template.tasks.length > 0 && (
                        <TemplateContentSection icon={<TaskAltOutlinedIcon fontSize="small" />} title="Tasks">
                            {template.tasks.map(task => (
                                <ListItem key={task.id} disableGutters sx={{ display: 'block', py: 0.35 }}>
                                    <Typography variant="body2" noWrap>{task.name}</Typography>
                                    {task.scheduledTime && (
                                        <Typography variant="caption" color="text.secondary">
                                            {formatTemplateTime(task.scheduledTime)}
                                        </Typography>
                                    )}
                                </ListItem>
                            ))}
                        </TemplateContentSection>
                    )}

                    {template.events.length === 0 && template.tasks.length === 0 && (
                        <Typography variant="body2" color="text.secondary">
                            This template is empty.
                        </Typography>
                    )}

                    {applyDays && applyDays.length > 0 && onApplyToDays && (
                        <ApplyToDays
                            key={`${template.id}:${applyDays.join()}`}
                            days={applyDays}
                            applying={applying}
                            onApply={dates => onApplyToDays(template, dates)}
                        />
                    )}
                </Stack>
            )}
        </Popover>
    );
}

/** Day chips to apply a template to one or several days of the week on screen at once. */
function ApplyToDays({ days, applying, onApply }: { days: string[]; applying: boolean; onApply: (dates: string[]) => void }) {
    const [chosen, setChosen] = useState<string[]>([]);
    const toggle = (day: string) => setChosen(current => current.includes(day)
        ? current.filter(item => item !== day)
        : [...current, day]);
    const allChosen = chosen.length === days.length;
    return (
        <Box component="form" onSubmit={event => { event.preventDefault(); if (chosen.length) onApply(chosen); }}>
            <Divider sx={{ mb: 1 }} />
            <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="caption" fontWeight={700} color="text.secondary">Apply to</Typography>
                <Button size="small" onClick={() => setChosen(allChosen ? [] : days)} sx={{ minWidth: 0 }}>
                    {allChosen ? 'None' : 'Every day'}
                </Button>
            </Stack>
            <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" role="group" aria-label="Days to apply the template to" sx={{ mt: 0.5 }}>
                {days.map(day => {
                    const selected = chosen.includes(day);
                    return (
                        <Chip
                            key={day}
                            size="small"
                            label={format(parseISO(`${day}T12:00:00`), 'EEE d')}
                            aria-pressed={selected}
                            color={selected ? 'primary' : 'default'}
                            variant={selected ? 'filled' : 'outlined'}
                            onClick={() => toggle(day)}
                        />
                    );
                })}
            </Stack>
            <Button type="submit" size="small" variant="contained" disabled={chosen.length === 0 || applying} sx={{ mt: 1 }} fullWidth>
                {applying ? 'Applying…' : chosen.length > 1 ? `Apply to ${chosen.length} days` : 'Apply'}
            </Button>
        </Box>
    );
}

function TemplateContentSection({
    icon,
    title,
    children,
}: {
    icon: React.ReactNode;
    title: string;
    children: React.ReactNode;
}) {
    return (
        <Box>
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 0.25, color: 'primary.main' }}>
                {icon}
                <Typography variant="caption" fontWeight={700}>{title}</Typography>
            </Stack>
            <Divider sx={{ mb: 0.25 }} />
            <List dense disablePadding>
                {children}
            </List>
        </Box>
    );
}

function formatTemplateTime(value: string): string {
    return value.slice(0, 5);
}

function formatTemplateTimeRange(startTime: string | null, endTime: string | null): string {
    if (!startTime) return 'Time not set';
    const start = formatTemplateTime(startTime);
    return endTime ? `${start}–${formatTemplateTime(endTime)}` : start;
}
