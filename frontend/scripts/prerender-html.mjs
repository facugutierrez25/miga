// La tarjeta pública se añade solo al HTML estático de la portada. Las rutas
// internas (incluidas invitaciones y demo) usan app.html, sin estos metadatos.
const shareTitle = 'Miga · Seguí tu plan sin complicarte'
const shareDescription = 'Organizá tus comidas, anotá lo que comiste y revisá cómo venís. Con o sin nutricionista.'
const shareImage = 'https://miga.uy/miga-compartir-v1.png'
const shareAlt = 'Miga. Seguí tu plan sin complicarte. Con o sin nutricionista.'

const shareHead = `<meta property="og:type" content="website" />
    <meta property="og:site_name" content="Miga" />
    <meta property="og:title" content="${shareTitle}" />
    <meta property="og:description" content="${shareDescription}" />
    <meta property="og:url" content="https://miga.uy/" />
    <meta property="og:image" content="${shareImage}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${shareAlt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${shareTitle}" />
    <meta name="twitter:description" content="${shareDescription}" />
    <meta name="twitter:image" content="${shareImage}" />
    <meta name="twitter:image:alt" content="${shareAlt}" />
    `

export function appHtml(template) {
  return template.replace(/<link rel="canonical"[^>]*>/g, '').replace(/<meta name="description"[^>]*>/g, '').replace('</head>', '<meta name="robots" content="noindex" /></head>')
}

export function homeHtml(template, content) {
  // La función de reemplazo evita interpretar secuencias especiales del HTML renderizado.
  return template.replace('</head>', () => shareHead + '</head>').replace('<div id="root"></div>', () => `<div id="root">${content}</div>`)
}
