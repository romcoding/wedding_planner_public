// Pictures are stored with the wedding itself, so they are made small here first.
const MAX_CHARS = 680_000 // the server accepts 700,000

export function scaledSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

// Display size on the board, keeping the picture's proportions when known.
export function fitInto({ width, height }, box) {
  const scale = box / Math.max(width, height, 1)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(Object.assign(new Error('unreadable'), { userMessage: 'This picture could not be read.' }))
    }
    img.src = url
  })
}

/** The JSON body for POST /images (a small JPEG data URL) and the picture's size. */
export async function imageToUpload(file) {
  const img = await loadImage(file)
  for (const [max, quality] of [[1400, 0.82], [1100, 0.75], [800, 0.7], [600, 0.6]]) {
    const size = scaledSize(img.naturalWidth || 800, img.naturalHeight || 800, max)
    const canvas = Object.assign(document.createElement('canvas'), size)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff' // JPEG has no transparency
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(img, 0, 0, size.width, size.height)
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl.length <= MAX_CHARS) {
      return {
        size,
        body: { file_url: dataUrl, filename: file.name || 'image.jpg', mime_type: 'image/jpeg', category: 'moodboard' },
      }
    }
  }
  throw Object.assign(new Error('too large'), { userMessage: 'This picture is too large.' })
}
