const { nativeImage } = require('electron');

const SHOWN_SIZE = 96;

/** A small PNG data URL of a large icon file, or null when Electron cannot read it. */
function shrinkIcon(file) {
    const image = nativeImage.createFromPath(file);
    return image.isEmpty() ? null : image.resize({ width: SHOWN_SIZE, quality: 'best' }).toDataURL();
}

module.exports = { shrinkIcon };
