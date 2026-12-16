const { app } = require('electron');

/** The icon Windows shows for a file, as a PNG data URL, or null when it has none. Windows only. */
async function fileIconDataUrl(file) {
    const image = await app.getFileIcon(file, { size: 'large' });
    return image.isEmpty() ? null : image.toDataURL();
}

module.exports = { fileIconDataUrl };
