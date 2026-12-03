import type { SvgIconComponent } from '@mui/icons-material';
import MenuBookRounded from '@mui/icons-material/MenuBookRounded';
import SportsEsportsRounded from '@mui/icons-material/SportsEsportsRounded';
import HikingRounded from '@mui/icons-material/HikingRounded';
import DirectionsWalkRounded from '@mui/icons-material/DirectionsWalkRounded';
import DirectionsRunRounded from '@mui/icons-material/DirectionsRunRounded';
import DirectionsBikeRounded from '@mui/icons-material/DirectionsBikeRounded';
import PoolRounded from '@mui/icons-material/PoolRounded';
import FitnessCenterRounded from '@mui/icons-material/FitnessCenterRounded';
import SelfImprovementRounded from '@mui/icons-material/SelfImprovementRounded';
import SpaRounded from '@mui/icons-material/SpaRounded';
import PodcastsRounded from '@mui/icons-material/PodcastsRounded';
import PianoRounded from '@mui/icons-material/PianoRounded';
import MusicNoteRounded from '@mui/icons-material/MusicNoteRounded';
import HeadphonesRounded from '@mui/icons-material/HeadphonesRounded';
import MovieRounded from '@mui/icons-material/MovieRounded';
import TvRounded from '@mui/icons-material/TvRounded';
import BakeryDiningRounded from '@mui/icons-material/BakeryDiningRounded';
import RestaurantRounded from '@mui/icons-material/RestaurantRounded';
import BrushRounded from '@mui/icons-material/BrushRounded';
import EditNoteRounded from '@mui/icons-material/EditNoteRounded';
import CallRounded from '@mui/icons-material/CallRounded';
import PeopleAltRounded from '@mui/icons-material/PeopleAltRounded';
import HotelRounded from '@mui/icons-material/HotelRounded';
import WeekendRounded from '@mui/icons-material/WeekendRounded';
import BathtubRounded from '@mui/icons-material/BathtubRounded';
import YardRounded from '@mui/icons-material/YardRounded';
import CodeRounded from '@mui/icons-material/CodeRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import ExtensionRounded from '@mui/icons-material/ExtensionRounded';
import SchoolRounded from '@mui/icons-material/SchoolRounded';
import LocalCafeRounded from '@mui/icons-material/LocalCafeRounded';
import CleaningServicesRounded from '@mui/icons-material/CleaningServicesRounded';
import ShoppingBagRounded from '@mui/icons-material/ShoppingBagRounded';
import PetsRounded from '@mui/icons-material/PetsRounded';
import PsychologyRounded from '@mui/icons-material/PsychologyRounded';
import InventoryRounded from '@mui/icons-material/InventoryRounded';
import CelebrationRounded from '@mui/icons-material/CelebrationRounded';
import InterestsRounded from '@mui/icons-material/InterestsRounded';

// Checked in order, so specific words come before broad ones ("podcast" before "listen", "shower" before "show").
// Each pattern matches at the start of a word, so "reading" and "games" match too. Common Linux app
// names are listed as well, so an app connected to an activity, or suggested as one, is recognised.
const RULES: { key: string; Icon: SvgIconComponent; pattern: RegExp }[] = [
    { key: 'podcast', Icon: PodcastsRounded, pattern: /\b(podcast|gpodder)/ },
    { key: 'read', Icon: MenuBookRounded, pattern: /\b(read|calibre|foliate|book|novel|manga|comic|kindle)/ },
    { key: 'game', Icon: SportsEsportsRounded, pattern: /\b(gam|steam|lutris|heroic|minecraft|retroarch|itch\.io|video ?game|xbox|playstation|ps5|nintendo|console)/ },
    { key: 'hike', Icon: HikingRounded, pattern: /\b(hik|trek|climb|boulder)/ },
    { key: 'walk', Icon: DirectionsWalkRounded, pattern: /\b(walk|stroll|wander)/ },
    { key: 'run', Icon: DirectionsRunRounded, pattern: /\b(run|jog|sprint)/ },
    { key: 'bike', Icon: DirectionsBikeRounded, pattern: /\b(bik|cycl|ride\b)/ },
    { key: 'swim', Icon: PoolRounded, pattern: /\b(swim|pool)/ },
    { key: 'exercise', Icon: FitnessCenterRounded, pattern: /\b(gym|exercis|workout|work out|lift|weights|fitness|train|sport|calisthen)/ },
    { key: 'stretch', Icon: SelfImprovementRounded, pattern: /\b(yoga|stretch|pilates)/ },
    { key: 'meditate', Icon: SpaRounded, pattern: /\b(meditat|breath|mindful|pray)/ },
    { key: 'instrument', Icon: PianoRounded, pattern: /\b(piano|keyboard|synth)/ },
    { key: 'play-music', Icon: MusicNoteRounded, pattern: /\b(guitar|ardour|lmms|bitwig|musescore|reaper|bass\b|drum|violin|ukulele|sing|instrument|practice music|produc)/ },
    { key: 'music', Icon: HeadphonesRounded, pattern: /\b(music|rhythmbox|elisa|strawberry|lollypop|tidal|deezer|amberol|listen|song|album|spotify|playlist|vinyl)/ },
    { key: 'bath', Icon: BathtubRounded, pattern: /\b(bath|shower|sauna|spa\b|skincare|self.?care)/ },
    { key: 'film', Icon: MovieRounded, pattern: /\b(movie|vlc|mpv|celluloid|film|cinema)/ },
    { key: 'tv', Icon: TvRounded, pattern: /\b(tv|kodi|plex|jellyfin|twitch|telly|show|series|anime|netflix|youtube|watch|stream)/ },
    { key: 'bake', Icon: BakeryDiningRounded, pattern: /\b(bak)/ },
    { key: 'cook', Icon: RestaurantRounded, pattern: /\b(cook|kitchen|recipe|dinner|lunch|meal|eat)/ },
    { key: 'art', Icon: BrushRounded, pattern: /\b(draw|krita|gimp|inkscape|blender|aseprite|paint|arts?\b|artwork|sketch|doodle|craft|knit|sew|crochet|pottery)/ },
    { key: 'write', Icon: EditNoteRounded, pattern: /\b(writ|journal|diary|poem|poetry|blog|story)/ },
    { key: 'call', Icon: CallRounded, pattern: /\b(call|phone|facetime)/ },
    { key: 'people', Icon: PeopleAltRounded, pattern: /\b(friend|discord|whatsapp|signal|telegram|family|social|date\b|party|hang|meet|visit|kids|partner)/ },
    { key: 'nap', Icon: HotelRounded, pattern: /\b(nap|sleep|snooze|bed)/ },
    { key: 'rest', Icon: WeekendRounded, pattern: /\b(rest|relax|chill|lounge|sofa|couch|unwind|leisure|free time)/ },
    { key: 'garden', Icon: YardRounded, pattern: /\b(garden|plant|flower)/ },
    { key: 'code', Icon: CodeRounded, pattern: /\b(cod|program|hack|side project|tinker)/ },
    { key: 'photo', Icon: PhotoCameraRounded, pattern: /\b(photo|darktable|digikam|shotwell|camera|film photo)/ },
    { key: 'puzzle', Icon: ExtensionRounded, pattern: /\b(puzzle|crossword|sudoku|lego|chess|board ?game|cards)/ },
    { key: 'learn', Icon: SchoolRounded, pattern: /\b(learn|study|language|course|lesson|duolingo|class)/ },
    { key: 'cafe', Icon: LocalCafeRounded, pattern: /\b(tea|coffee|cafe|café)/ },
    { key: 'clean', Icon: CleaningServicesRounded, pattern: /\b(clean|tidy|chore|laundry|declutter)/ },
    { key: 'shop', Icon: ShoppingBagRounded, pattern: /\b(shop|groceries|market)/ },
    { key: 'pet', Icon: PetsRounded, pattern: /\b(dog|cat|pet|puppy)/ },
    { key: 'focus', Icon: PsychologyRounded, pattern: /\b(focus|deep work|think)/ },
    { key: 'admin', Icon: InventoryRounded, pattern: /\b(admin|email|inbox|paperwork|errand|bills)/ },
    { key: 'fun', Icon: CelebrationRounded, pattern: /\b(fun|play|treat)/ },
];

// Kinds that are leisure rather than work or chores: apps of these kinds are offered as activities.
export const LEISURE_KINDS = new Set([
    'podcast', 'read', 'game', 'instrument', 'play-music', 'music', 'film', 'tv', 'art', 'photo', 'puzzle', 'people', 'call',
]);

export interface ActivityIcon {
    // Stable name for what was recognised; null when nothing was and the generic icon is used.
    key: string | null;
    Icon: SvgIconComponent;
}

/** An icon for an activity, recognised from words in its name; a generic one when nothing matches. */
export function activityIcon(name: string): ActivityIcon {
    const text = name.toLowerCase();
    const rule = RULES.find(({ pattern }) => pattern.test(text));
    return rule ? { key: rule.key, Icon: rule.Icon } : { key: null, Icon: InterestsRounded };
}
