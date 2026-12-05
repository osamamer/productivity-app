import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputBase, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { pathService } from '../../../services/api/pathService';
import { PATH_ICONS, type Path, type PathDraft } from '../../../types/Path';
import { PATH_COLORS, PATH_ICON_COMPONENTS } from '../pathIcons';

interface Props {
    path: Path;
    run: (action: () => Promise<unknown>, failure: string) => Promise<void>;
    onDeleted: () => void;
}

/** The path's name, icon and colour, edited in place, with pause and delete tucked in a menu. */
export function BuilderHeader({ path, run, onDeleted }: Props) {
    const [name, setName] = useState(path.name);
    const [iconMenu, setIconMenu] = useState<HTMLElement | null>(null);
    const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const Icon = PATH_ICON_COMPONENTS[path.icon] ?? PATH_ICON_COMPONENTS.mind;
    useEffect(() => setName(path.name), [path.name]);
    const save = (draft: PathDraft) => run(() => pathService.updatePath(path.id, draft), 'Could not save the path');

    const saveName = () => {
        const trimmed = name.trim();
        if (!trimmed) return setName(path.name);
        if (trimmed !== path.name) void save({ name: trimmed });
    };

    const remove = async (event: FormEvent) => {
        event.preventDefault();
        setConfirmDelete(false);
        await run(() => pathService.deletePath(path.id), 'Could not delete the path');
        onDeleted();
    };

    return (
        <Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px 20px' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, flex: '1 1 260px' }}>
                    <Tooltip title="All paths">
                        <IconButton component={RouterLink} to="/paths" aria-label="All paths" size="small" sx={{ ml: -0.75 }}><ArrowBackRoundedIcon /></IconButton>
                    </Tooltip>
                    <Tooltip title="Change icon">
                        <IconButton aria-label="Change icon" onClick={event => setIconMenu(event.currentTarget)}
                                    size="small" sx={{ color: path.color, bgcolor: `${path.color}2e`, borderRadius: 2.25, '&:hover': { bgcolor: `${path.color}44` } }}>
                            <Icon />
                        </IconButton>
                    </Tooltip>
                    <InputBase value={name} inputProps={{ 'aria-label': 'Path name', maxLength: 60 }} onChange={event => setName(event.target.value)}
                               onBlur={saveName} onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
                               sx={{ fontSize: '1.5rem', fontWeight: 750, letterSpacing: '-0.03em', flex: 1, minWidth: 0,
                                   '& input': { borderBottom: '2px dashed transparent', py: 0 }, '& input:hover, & input:focus': { borderBottomColor: 'divider' } }} />
                    {path.paused && <Typography color="text.secondary">paused</Typography>}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    {PATH_COLORS.map(color => (
                        <Box key={color} component="button" type="button" aria-label={`Colour ${color}`} aria-pressed={color === path.color}
                             onClick={() => color !== path.color && save({ color })}
                             sx={{ width: 16, height: 16, borderRadius: '50%', border: 0, cursor: 'pointer', background: color,
                                 boxShadow: color === path.color ? `0 0 0 2px var(--mui-palette-background-default, transparent), 0 0 0 4px ${color}` : 'none' }} />
                    ))}
                    <IconButton aria-label="More" size="small" onClick={event => setMoreMenu(event.currentTarget)} sx={{ ml: 1 }}><MoreVertRoundedIcon /></IconButton>
                </Box>
            </Box>
            <Menu anchorEl={iconMenu} open={Boolean(iconMenu)} onClose={() => setIconMenu(null)}
                  MenuListProps={{ sx: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', p: 0.5 } }}>
                {PATH_ICONS.map(icon => {
                    const Option = PATH_ICON_COMPONENTS[icon];
                    return (
                        <MenuItem key={icon} aria-label={`Icon ${icon}`} selected={icon === path.icon} sx={{ justifyContent: 'center', color: icon === path.icon ? path.color : 'text.secondary' }}
                                  onClick={() => { setIconMenu(null); if (icon !== path.icon) void save({ icon }); }}>
                            <Option />
                        </MenuItem>
                    );
                })}
            </Menu>
            <Menu anchorEl={moreMenu} open={Boolean(moreMenu)} onClose={() => setMoreMenu(null)}>
                <MenuItem onClick={() => { setMoreMenu(null); void save({ paused: !path.paused }); }}>{path.paused ? 'Resume path' : 'Pause path'}</MenuItem>
                <MenuItem onClick={() => { setMoreMenu(null); setConfirmDelete(true); }} sx={{ color: 'error.main' }}>Delete path…</MenuItem>
            </Menu>
            <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} PaperProps={{ component: 'form', onSubmit: remove }} aria-labelledby="delete-path-title">
                <DialogTitle id="delete-path-title">Delete {path.name}?</DialogTitle>
                <DialogContent>
                    <Typography variant="body2">Its destinations and steps go with it. Your stats and their entries stay, and tasks stay without a destination.</Typography>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setConfirmDelete(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button type="submit" color="error" variant="contained" sx={{ textTransform: 'none', fontWeight: 700 }}>Delete path</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
