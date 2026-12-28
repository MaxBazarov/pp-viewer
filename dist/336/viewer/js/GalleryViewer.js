const GALLERY_TOP_MARGIN = 80
const GALLERY_GROUP_VMARGIN = 40
const GALLERY_LEFTRIGH_MARGIN = 40

const GALLERY_FRAME_LABEL_HEIGHT = 32
const GALLERY_FRAME_LABEL_MINZOOM = 0.2

const GALLERY_MIN_ZOOM = 0.05
const GALLERY_MAX_ZOOM = 3

const ZOOM_MODE_OPT = "opt"

const svgNS = "http://www.w3.org/2000/svg";

//  https://github.com/onury/invert-color/blob/master/lib/invert.js
var DEFAULT_THRESHOLD = Math.sqrt(1.05 * 0.05) - 0.05;
var RE_HEX = /^(?:[0-9a-f]{3}){1,2}$/i;
var DEFAULT_BW = {
    black: '#000000',
    white: '#ffffff',
    threshold: DEFAULT_THRESHOLD
};
// -------------------------------
// HELPER METHODS
// -------------------------------
function padz(str, len)
{
    if (len === void 0) { len = 2; }
    return (new Array(len).join('0') + str).slice(-len);
}
function hexToRgbArray(hex)
{
    if (hex.slice(0, 1) === '#')
        hex = hex.slice(1);
    if (!RE_HEX.test(hex))
        throw new Error("Invalid HEX color: \"" + hex + "\"");
    // normalize / convert 3-chars hex to 6-chars.
    if (hex.length === 3)
    {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16) // b
    ];
}
function toRGB(c)
{
    return { r: c[0], g: c[1], b: c[2] };
}
function toRgbArray(c)
{
    if (!c)
        throw new Error('Invalid color value');
    if (Array.isArray(c))
        return c;
    return typeof c === 'string' ? hexToRgbArray(c) : [c.r, c.g, c.b];
}
// http://stackoverflow.com/a/3943023/112731
function getLuminance(c)
{
    var i, x;
    var a = []; // so we don't mutate
    for (i = 0; i < c.length; i++)
    {
        x = c[i] / 255;
        a[i] = x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function invertToBW(color, bw, asArr)
{
    var options = (bw === true)
        ? DEFAULT_BW
        : Object.assign({}, DEFAULT_BW, bw);
    return getLuminance(color) > options.threshold
        ? (asArr ? hexToRgbArray(options.black) : options.black)
        : (asArr ? hexToRgbArray(options.white) : options.white);
}
// -------------------------------
// PUBLIC MEMBERS
// -------------------------------
/**
 *  Generates inverted (opposite) version of the given color.
 *  @param {Color} color - Color to be inverted.
 *  @param {BlackWhite|boolean} [bw=false] - Whether to amplify the inversion to
 *  black or white. Provide an object to customize black/white colors.
 *  @returns {HexColor} - Hexadecimal representation of the inverted color.
 */
function invertColor(color, bw)
{
    if (bw === void 0) { bw = false; }
    color = toRgbArray(color);
    if (bw)
        return invertToBW(color, bw);
    return '#' + color.map(function (c) { return padz((255 - c).toString(16)); }).join('');
}
// -------------------------------

// Renders gallery previews and their cards (shadow + active border) through a
// single shared WebGL context.
// The canvas itself is viewport-sized (and fixed). Each frame it draws only
// the pages that intersect the scroll viewport, computing their boxes from
// the stored layout coordinates. Frame hit testing is done on the canvas.
const GALLERY_CARD_RADIUS = 5
const GALLERY_CARD_BORDER_WIDTH = 3
const GALLERY_SHADOW_HOVER_DURATION = 240
const GALLERY_FULL_IMAGE_ZOOM = 0.5
const GALLERY_LABEL_FONT_SIZE = 12

const GALLERY_SHADOW_NORMAL = { offsetY: 2, blur: 4, spread: 1, alpha: 0.08 }
const GALLERY_SHADOW_HOVER = { offsetY: 5, blur: 32, spread: 0, alpha: 0.3 }

function galleryPreviewSrc(page)
{
    const name = "previews/" + page.image
    if (story.singleFile)
        return IMAGES[name] || IMAGES[encodeURIComponent(name)]
    return encodeURIComponent(viewer.files) + "/" + name
}

// Full-size image used when the gallery zoom is at least 50%.
function galleryFullSrc(page)
{
    if (story.singleFile)
        return IMAGES[page.image] || IMAGES[encodeURIComponent(page.image)]
    return encodeURIComponent(viewer.files) + "/" + page.image
}

let galleryLabelFontInfo = null

function galleryGetLabelFontInfo()
{
    if (!galleryLabelFontInfo)
    {
        const style = getComputedStyle(document.body)
        galleryLabelFontInfo = {
            family: style.fontFamily,
            lineHeight: parseFloat(style.lineHeight) || 20
        }
    }
    return galleryLabelFontInfo
}

// Builds a single-line label texture. The label never wraps: long titles simply
// get a wider texture. Text is rendered at the current device pixel ratio.
function galleryBuildLabelCanvas(label, dpr)
{
    const text = label.text || ""
    const comment = label.commentText || ""
    if (!text && !comment) return null

    const fontInfo = galleryGetLabelFontInfo()
    const titleFont = GALLERY_LABEL_FONT_SIZE + "px " + fontInfo.family
    const commentFont = "bold " + GALLERY_LABEL_FONT_SIZE + "px " + fontInfo.family
    const lineHeight = fontInfo.lineHeight

    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    ctx.font = titleFont
    const titleWidth = text ? ctx.measureText(text).width : 0
    let commentWidth = 0
    if (comment)
    {
        ctx.font = commentFont
        commentWidth = ctx.measureText(comment).width
    }

    const gap = comment ? 8 : 0
    const textWidth = titleWidth + gap + commentWidth
    if (textWidth <= 0) return null

    // A little transparent padding prevents clipping glyph overhangs.
    const cssWidth = textWidth + 2
    const cssHeight = lineHeight

    canvas.width = Math.max(1, Math.ceil(cssWidth * dpr))
    canvas.height = Math.max(1, Math.ceil(cssHeight * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cssWidth, cssHeight)
    ctx.textBaseline = "middle"
    ctx.fillStyle = label.color

    ctx.font = titleFont
    ctx.fillText(text, 0, cssHeight / 2)
    if (comment)
    {
        ctx.font = commentFont
        ctx.fillText(comment, titleWidth + gap, cssHeight / 2)
    }

    return {
        canvas: canvas,
        width: canvas.width / dpr,
        height: canvas.height / dpr
    }
}

// Label positions mirror the old DOM labels. Fonts stay 12px; the label moves
// with the page and zooms out of sight below GALLERY_FRAME_LABEL_MINZOOM.
function galleryLabelRenderBox(label, zoom, baseLeft, baseTop)
{
    const source = label.source
    const styleLeft = Math.round(source.globalLeft * zoom + GALLERY_LEFTRIGH_MARGIN)
    const labelTopScene = source.globalTop
        - (zoom < 0.5 ? (GALLERY_FRAME_LABEL_HEIGHT / zoom * 0.6) : GALLERY_FRAME_LABEL_HEIGHT)
    const styleTop = Math.round(labelTopScene * zoom + GALLERY_TOP_MARGIN)
    return {
        left: baseLeft + styleLeft,
        top: baseTop + styleTop
    }
}

function galleryPageHoverMix(page, now = performance.now())
{
    const target = page.galleryHoverTarget || 0
    if (page.galleryHoverStart == null) return target

    const elapsed = now - page.galleryHoverStart
    if (elapsed >= GALLERY_SHADOW_HOVER_DURATION) return target

    const t = Math.max(0, elapsed / GALLERY_SHADOW_HOVER_DURATION)
    const eased = t * t * (3 - 2 * t)
    const from = page.galleryHoverFrom || 0
    return from + (target - from) * eased
}

// Returns the card (border-box), active-border and animated shadow geometry
// in CSS pixels. Only frame pages have a visible card; non-frame items are
// plain previews (annotations, titles, etc.).
function galleryCardStyle(page, box)
{
    if (!page.isFrame) return null

    const active = box.active
    const hover = galleryPageHoverMix(page)
    const borderWidth = active ? GALLERY_CARD_BORDER_WIDTH : 0

    return {
        active: active,
        hover: hover,
        borderWidth: borderWidth,
        radius: GALLERY_CARD_RADIUS,
        card: {
            left: box.left - borderWidth,
            top: box.top - borderWidth,
            width: box.width + borderWidth * 2,
            height: box.height + borderWidth * 2
        },
        shadow: {
            offsetY: GALLERY_SHADOW_NORMAL.offsetY + (GALLERY_SHADOW_HOVER.offsetY - GALLERY_SHADOW_NORMAL.offsetY) * hover,
            blur: GALLERY_SHADOW_NORMAL.blur + (GALLERY_SHADOW_HOVER.blur - GALLERY_SHADOW_NORMAL.blur) * hover,
            spread: GALLERY_SHADOW_NORMAL.spread + (GALLERY_SHADOW_HOVER.spread - GALLERY_SHADOW_NORMAL.spread) * hover,
            alpha: GALLERY_SHADOW_NORMAL.alpha + (GALLERY_SHADOW_HOVER.alpha - GALLERY_SHADOW_NORMAL.alpha) * hover
        }
    }
}

let galleryAccentColorCache = { source: null, value: null }

function galleryAccentColor()
{
    const source = (getComputedStyle(document.documentElement).getPropertyValue("--color-accent") || "").trim() || "#007AFF"
    if (galleryAccentColorCache.source === source) return galleryAccentColorCache.value

    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext("2d")
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = source
    ctx.fillRect(0, 0, 1, 1)
    const data = ctx.getImageData(0, 0, 1, 1).data
    const value = [data[0] / 255, data[1] / 255, data[2] / 255, data[3] / 255]

    galleryAccentColorCache.source = source
    galleryAccentColorCache.value = value
    return value
}

// Adds a rounded rectangle to the current 2D path. The caller owns beginPath().
function galleryTraceRoundedRect(ctx, x, y, width, height, radius)
{
    const r = Math.max(0, Math.min(radius, width / 2, height / 2))
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + width - r, y)
    ctx.quadraticCurveTo(x + width, y, x + width, y + r)
    ctx.lineTo(x + width, y + height - r)
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
    ctx.lineTo(x + r, y + height)
    ctx.quadraticCurveTo(x, y + height, x, y + height - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
}

class GalleryWebGLRenderer
{
    constructor(owner, canvas)
    {
        this.owner = owner
        this.canvas = canvas
        this.gl = null
        this.isWebGL2 = false
        this.program = null
        this.shadowProgram = null
        this.borderProgram = null
        this.quadBuffer = null
        this.maxTextureSize = 0
        this.contextLost = false

        this.entries = []
        this.entryByIndex = new Map()
        this.labelCache = new Map()

        this.canvas.addEventListener("webglcontextlost", (event) =>
        {
            event.preventDefault()
            this._handleContextLost()
        }, false)

        this.canvas.addEventListener("webglcontextrestored", () =>
        {
            this._handleContextRestored()
        }, false)

        this._initGL()
    }

    _initGL()
    {
        if (!this.gl)
        {
            const attrs = {
                alpha: true,
                antialias: false,
                premultipliedAlpha: true,
                preserveDrawingBuffer: true,
                powerPreference: "high-performance"
            }

            this.gl = this.canvas.getContext("webgl2", attrs)
            this.isWebGL2 = !!this.gl
            if (!this.gl)
            {
                this.gl = this.canvas.getContext("webgl", attrs)
                    || this.canvas.getContext("experimental-webgl", attrs)
                this.isWebGL2 = false
            }
        }

        const gl = this.gl
        if (!gl || gl.isContextLost()) return

        this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
        this._initProgram()
        this._initShadowProgram()
        this._initBorderProgram()

        gl.disable(gl.DEPTH_TEST)
        gl.disable(gl.CULL_FACE)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        gl.clearColor(0, 0, 0, 0)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    }

    _initProgram()
    {
        const gl = this.gl

        const vertexSource = this.isWebGL2
            ? `#version 300 es
               in vec2 aPos;
               out vec2 vUv;
               uniform vec4 uRect;
               uniform vec2 uViewport;
               void main()
               {
                   vec2 p = uRect.xy + aPos * uRect.zw;
                   vec2 ndc = vec2(p.x / uViewport.x * 2.0 - 1.0,
                                   1.0 - p.y / uViewport.y * 2.0);
                   gl_Position = vec4(ndc, 0.0, 1.0);
                   vUv = aPos;
               }`
            : `attribute vec2 aPos;
               varying vec2 vUv;
               uniform vec4 uRect;
               uniform vec2 uViewport;
               void main()
               {
                   vec2 p = uRect.xy + aPos * uRect.zw;
                   vec2 ndc = vec2(p.x / uViewport.x * 2.0 - 1.0,
                                   1.0 - p.y / uViewport.y * 2.0);
                   gl_Position = vec4(ndc, 0.0, 1.0);
                   vUv = aPos;
               }`

        const fragmentSource = this.isWebGL2
            ? `#version 300 es
               precision mediump float;
               in vec2 vUv;
               out vec4 outColor;
               uniform sampler2D uTex;
               uniform float uOpacity;
               void main()
               {
                   vec4 c = texture(uTex, vUv);
                   outColor = vec4(c.rgb * c.a * uOpacity, c.a * uOpacity);
               }`
            : `precision mediump float;
               varying vec2 vUv;
               uniform sampler2D uTex;
               uniform float uOpacity;
               void main()
               {
                   vec4 c = texture2D(uTex, vUv);
                   gl_FragColor = vec4(c.rgb * c.a * uOpacity, c.a * uOpacity);
               }`

        const program = this._createProgram(vertexSource, fragmentSource)
        if (!program) return

        this.program = program
        this.aPos = gl.getAttribLocation(program, "aPos")
        this.uRect = gl.getUniformLocation(program, "uRect")
        this.uViewport = gl.getUniformLocation(program, "uViewport")
        this.uTex = gl.getUniformLocation(program, "uTex")
        this.uOpacity = gl.getUniformLocation(program, "uOpacity")

        this.quadBuffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            0, 0,  1, 0,  0, 1,  1, 1
        ]), gl.STATIC_DRAW)
    }

    _compileShader(type, source)
    {
        const gl = this.gl
        const shader = gl.createShader(type)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        {
            console.error("Gallery WebGL shader compile failed: " + gl.getShaderInfoLog(shader))
            gl.deleteShader(shader)
            return null
        }
        return shader
    }

    _createProgram(vertexSource, fragmentSource)
    {
        const gl = this.gl
        const vertexShader = this._compileShader(gl.VERTEX_SHADER, vertexSource)
        const fragmentShader = this._compileShader(gl.FRAGMENT_SHADER, fragmentSource)
        if (!vertexShader || !fragmentShader) return null

        const program = gl.createProgram()
        gl.attachShader(program, vertexShader)
        gl.attachShader(program, fragmentShader)
        gl.linkProgram(program)
        gl.deleteShader(vertexShader)
        gl.deleteShader(fragmentShader)

        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        {
            console.error("Gallery WebGL program link failed: " + gl.getProgramInfoLog(program))
            gl.deleteProgram(program)
            return null
        }

        return program
    }

    _getCardVertexSource()
    {
        return this.isWebGL2
            ? `#version 300 es
               in vec2 aPos;
               out vec2 vPixel;
               uniform vec4 uRect;
               uniform vec2 uViewport;
               void main()
               {
                   vec2 p = uRect.xy + aPos * uRect.zw;
                   vPixel = p;
                   gl_Position = vec4(p.x / uViewport.x * 2.0 - 1.0,
                                      1.0 - p.y / uViewport.y * 2.0,
                                      0.0, 1.0);
               }`
            : `attribute vec2 aPos;
               varying vec2 vPixel;
               uniform vec4 uRect;
               uniform vec2 uViewport;
               void main()
               {
                   vec2 p = uRect.xy + aPos * uRect.zw;
                   vPixel = p;
                   gl_Position = vec4(p.x / uViewport.x * 2.0 - 1.0,
                                      1.0 - p.y / uViewport.y * 2.0,
                                      0.0, 1.0);
               }`
    }

    _initShadowProgram()
    {
        const gl = this.gl
        const vertexSource = this._getCardVertexSource()
        const fragmentSource = this.isWebGL2
            ? `#version 300 es
               precision mediump float;
               in vec2 vPixel;
               out vec4 outColor;
               uniform vec2 uCardCenter;
               uniform vec2 uCardHalf;
               uniform float uRadius;
               uniform vec2 uOffset;
               uniform float uSpread;
               uniform float uBlur;
               uniform vec4 uColor;
               float sdRoundRect(vec2 p, vec2 b, float r)
               {
                   vec2 q = abs(p) - b + vec2(r);
                   return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
               }
               void main()
               {
                   float dCard = sdRoundRect(vPixel - uCardCenter, uCardHalf, uRadius);
                   float clipMask = smoothstep(0.0, 1.0, dCard);

                   vec2 shadowCenter = uCardCenter + uOffset;
                   vec2 shadowHalf = max(uCardHalf + vec2(uSpread), vec2(0.0));
                   float shadowRadius = max(0.0, uRadius + uSpread);
                   float dShadow = sdRoundRect(vPixel - shadowCenter, shadowHalf, shadowRadius);

                   float blur = max(uBlur, 0.0001);
                   float shadow = 1.0 - smoothstep(-blur, blur, dShadow);
                   float alpha = uColor.a * shadow * clipMask;
                   outColor = vec4(uColor.rgb * alpha, alpha);
               }`
            : `precision mediump float;
               varying vec2 vPixel;
               uniform vec2 uCardCenter;
               uniform vec2 uCardHalf;
               uniform float uRadius;
               uniform vec2 uOffset;
               uniform float uSpread;
               uniform float uBlur;
               uniform vec4 uColor;
               float sdRoundRect(vec2 p, vec2 b, float r)
               {
                   vec2 q = abs(p) - b + vec2(r);
                   return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
               }
               void main()
               {
                   float dCard = sdRoundRect(vPixel - uCardCenter, uCardHalf, uRadius);
                   float clipMask = smoothstep(0.0, 1.0, dCard);

                   vec2 shadowCenter = uCardCenter + uOffset;
                   vec2 shadowHalf = max(uCardHalf + vec2(uSpread), vec2(0.0));
                   float shadowRadius = max(0.0, uRadius + uSpread);
                   float dShadow = sdRoundRect(vPixel - shadowCenter, shadowHalf, shadowRadius);

                   float blur = max(uBlur, 0.0001);
                   float shadow = 1.0 - smoothstep(-blur, blur, dShadow);
                   float alpha = uColor.a * shadow * clipMask;
                   gl_FragColor = vec4(uColor.rgb * alpha, alpha);
               }`

        const program = this._createProgram(vertexSource, fragmentSource)
        if (!program) return

        this.shadowProgram = program
        this.shadowAPos = gl.getAttribLocation(program, "aPos")
        this.shadowURect = gl.getUniformLocation(program, "uRect")
        this.shadowUViewport = gl.getUniformLocation(program, "uViewport")
        this.shadowUCardCenter = gl.getUniformLocation(program, "uCardCenter")
        this.shadowUCardHalf = gl.getUniformLocation(program, "uCardHalf")
        this.shadowURadius = gl.getUniformLocation(program, "uRadius")
        this.shadowUOffset = gl.getUniformLocation(program, "uOffset")
        this.shadowUSpread = gl.getUniformLocation(program, "uSpread")
        this.shadowUBlur = gl.getUniformLocation(program, "uBlur")
        this.shadowUColor = gl.getUniformLocation(program, "uColor")
    }

    _initBorderProgram()
    {
        const gl = this.gl
        const vertexSource = this._getCardVertexSource()
        const fragmentSource = this.isWebGL2
            ? `#version 300 es
               precision mediump float;
               in vec2 vPixel;
               out vec4 outColor;
               uniform vec2 uCenter;
               uniform vec2 uHalf;
               uniform float uWidth;
               uniform float uOuterRadius;
               uniform vec4 uColor;
               float sdRoundRect(vec2 p, vec2 b, float r)
               {
                   vec2 q = abs(p) - b + vec2(r);
                   return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
               }
               void main()
               {
                   float innerRadius = max(0.0, uOuterRadius - uWidth);
                   float dOuter = sdRoundRect(vPixel - uCenter, uHalf + vec2(uWidth), uOuterRadius);
                   float dInner = sdRoundRect(vPixel - uCenter, uHalf, innerRadius);
                   float aa = 1.0;
                   float outerMask = 1.0 - smoothstep(-aa, aa, dOuter);
                   float innerMask = smoothstep(-aa, aa, dInner);
                   float alpha = uColor.a * outerMask * innerMask;
                   outColor = vec4(uColor.rgb * alpha, alpha);
               }`
            : `precision mediump float;
               varying vec2 vPixel;
               uniform vec2 uCenter;
               uniform vec2 uHalf;
               uniform float uWidth;
               uniform float uOuterRadius;
               uniform vec4 uColor;
               float sdRoundRect(vec2 p, vec2 b, float r)
               {
                   vec2 q = abs(p) - b + vec2(r);
                   return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
               }
               void main()
               {
                   float innerRadius = max(0.0, uOuterRadius - uWidth);
                   float dOuter = sdRoundRect(vPixel - uCenter, uHalf + vec2(uWidth), uOuterRadius);
                   float dInner = sdRoundRect(vPixel - uCenter, uHalf, innerRadius);
                   float aa = 1.0;
                   float outerMask = 1.0 - smoothstep(-aa, aa, dOuter);
                   float innerMask = smoothstep(-aa, aa, dInner);
                   float alpha = uColor.a * outerMask * innerMask;
                   gl_FragColor = vec4(uColor.rgb * alpha, alpha);
               }`

        const program = this._createProgram(vertexSource, fragmentSource)
        if (!program) return

        this.borderProgram = program
        this.borderAPos = gl.getAttribLocation(program, "aPos")
        this.borderURect = gl.getUniformLocation(program, "uRect")
        this.borderUViewport = gl.getUniformLocation(program, "uViewport")
        this.borderUCenter = gl.getUniformLocation(program, "uCenter")
        this.borderUHalf = gl.getUniformLocation(program, "uHalf")
        this.borderUWidth = gl.getUniformLocation(program, "uWidth")
        this.borderUOuterRadius = gl.getUniformLocation(program, "uOuterRadius")
        this.borderUColor = gl.getUniformLocation(program, "uColor")
    }

    _handleContextLost()
    {
        this.contextLost = true
        this.program = null
        this.shadowProgram = null
        this.borderProgram = null
        this.quadBuffer = null
        this.labelCache.clear()

        this.entries.forEach(function (entry)
        {
            entry.texture = null
            entry.loaded = false
            entry.loading = false
            entry.failed = false
            entry.fullTexture = null
            entry.fullLoaded = false
            entry.fullLoading = false
            entry.fullFailed = false
        })
    }

    _handleContextRestored()
    {
        this.contextLost = false
        this.program = null
        this.quadBuffer = null
        this._initGL()

        if (this.owner.galleryRenderer !== this) return
        if (!this.program || !this.shadowProgram || !this.borderProgram)
        {
            this.owner._enableCanvas2DFallback("WebGL card programs failed")
            return
        }

        this.entries.forEach(function (entry)
        {
            entry.texture = null
            entry.loaded = false
            entry.failed = false
            entry.fullTexture = null
            entry.fullLoaded = false
            entry.fullFailed = false
            this._uploadLoadedEntry(entry)
            this._uploadLoadedFullEntry(entry)
        }, this)

        this.owner._scheduleRender()
    }

    addPage(page)
    {
        let entry = this.entryByIndex.get(page.index)
        if (entry) return entry

        entry = {
            page: page,
            index: page.index,
            src: galleryPreviewSrc(page),
            fullSrc: galleryFullSrc(page),
            texture: null,
            loaded: false,
            failed: false,
            loading: false,
            image: null,
            fullTexture: null,
            fullLoaded: false,
            fullFailed: false,
            fullLoading: false,
            fullImage: null
        }

        this.entryByIndex.set(page.index, entry)
        this.entries.push(entry)
        this._loadEntry(entry)
        return entry
    }

    _loadEntry(entry)
    {
        if (entry.loaded || entry.loading || entry.failed) return
        if (!this.gl || this.contextLost) return
        if (this.owner.galleryRenderer !== this) return

        entry.loading = true

        const image = new Image()
        entry.image = image

        image.onload = () =>
        {
            if (entry.image !== image) return
            entry.loading = false

            // The owner may have switched to the 2D fallback while this image
            // was loading. The fallback renderer reads entry.image directly.
            if (this.owner.galleryRenderer !== this)
            {
                this.owner._scheduleRender()
                return
            }

            if (!this.gl || this.contextLost) return
            this._uploadLoadedEntry(entry)
            this.owner._scheduleRender()
        }

        image.onerror = () =>
        {
            if (entry.image !== image) return
            entry.loading = false
            entry.failed = true
            console.warn("Gallery WebGL: cannot load '" + entry.src + "'")
        }

        image.src = entry.src
    }

    _uploadLoadedEntry(entry)
    {
        const image = entry.image
        if (!image || !image.complete || image.naturalWidth <= 0) return

        try
        {
            entry.texture = this._uploadTexture(image)
            if (!entry.texture)
            {
                entry.failed = true
                return
            }
            entry.loaded = true
            entry.failed = false
        } catch (error)
        {
            this._handleUploadError(entry, error)
        }
    }

    _handleUploadError(entry, error)
    {
        entry.loaded = false
        entry.texture = null

        // Local file:// images can be displayed by an <img>, but the browser
        // treats them as cross-origin for WebGL texture uploads. Switch the
        // gallery to the Canvas2D renderer so the exported prototype still
        // works when opened directly from disk.
        if (error && error.name === "SecurityError")
        {
            this.owner._onWebGLTextureBlocked(error)
            return
        }

        entry.failed = true
        console.warn("Gallery WebGL: cannot upload '" + entry.src + "'", error)
    }

    _loadFullEntry(entry)
    {
        if (entry.fullLoaded || entry.fullLoading || entry.fullFailed) return
        if (!this.gl || this.contextLost) return
        if (this.owner.galleryRenderer !== this) return

        entry.fullLoading = true
        const image = new Image()
        entry.fullImage = image

        image.onload = () =>
        {
            if (entry.fullImage !== image) return
            entry.fullLoading = false

            // If the owner switched to the 2D fallback while this loaded, the
            // full image is still useful to the fallback renderer.
            if (this.owner.galleryRenderer !== this)
            {
                entry.fullLoaded = true
                this.owner._scheduleRender()
                return
            }

            if (!this.gl || this.contextLost) return
            this._uploadLoadedFullEntry(entry)
            this.owner._scheduleRender()
        }

        image.onerror = () =>
        {
            if (entry.fullImage !== image) return
            entry.fullLoading = false
            entry.fullFailed = true
            console.warn("Gallery WebGL: cannot load full image '" + entry.fullSrc + "'")
        }

        image.src = entry.fullSrc
    }

    _uploadLoadedFullEntry(entry)
    {
        const image = entry.fullImage
        if (!image || !image.complete || image.naturalWidth <= 0) return

        try
        {
            const texture = this._uploadTexture(image)
            if (!texture)
            {
                entry.fullFailed = true
                return
            }
            entry.fullTexture = texture
            entry.fullLoaded = true
            entry.fullFailed = false
        } catch (error)
        {
            entry.fullLoaded = false
            entry.fullTexture = null

            if (error && error.name === "SecurityError")
            {
                entry.fullLoaded = true
                this.owner._onWebGLTextureBlocked(error)
                return
            }

            entry.fullFailed = true
            console.warn("Gallery WebGL: cannot upload full image '" + entry.fullSrc + "'", error)
        }
    }

    _uploadTexture(image)
    {
        const gl = this.gl
        const width = image.naturalWidth || image.width
        const height = image.naturalHeight || image.height
        if (width <= 0 || height <= 0) return null
        if (width > this.maxTextureSize || height > this.maxTextureSize)
        {
            console.warn("Gallery WebGL: image is too large for the GPU (" + width + "x" + height + ")")
            return null
        }

        const texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)

        // WebGL2 supports mipmaps for non-power-of-two textures. In WebGL1
        // only use them when the image dimensions happen to be power-of-two.
        const isPOT = (width & (width - 1)) === 0 && (height & (height - 1)) === 0
        const useMipmaps = this.isWebGL2 || isPOT
        if (useMipmaps) gl.generateMipmap(gl.TEXTURE_2D)

        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
            useMipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        return texture
    }

    setSize(width, height)
    {
        if (this.canvas.width !== width) this.canvas.width = width
        if (this.canvas.height !== height) this.canvas.height = height
        if (this.gl) this.gl.viewport(0, 0, width, height)
    }

    _drawTexture(texture, x, y, width, height, opacity)
    {
        const gl = this.gl
        gl.useProgram(this.program)
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer)
        gl.enableVertexAttribArray(this.aPos)
        gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0)
        gl.uniform2f(this.uViewport, this.canvas.width, this.canvas.height)
        gl.activeTexture(gl.TEXTURE0)
        gl.uniform1i(this.uTex, 0)
        gl.uniform4f(this.uRect, x, y, width, height)
        gl.uniform1f(this.uOpacity, opacity)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    _drawShadow(cardStyle, box, canvasRect, scaleX, scaleY)
    {
        const gl = this.gl
        const cssCard = cardStyle.card
        const cardX = (cssCard.left - canvasRect.left) * scaleX
        const cardY = (cssCard.top - canvasRect.top) * scaleY
        const cardW = cssCard.width * scaleX
        const cardH = cssCard.height * scaleY
        if (cardW <= 0 || cardH <= 0) return

        const radius = Math.min(cardStyle.radius * scaleX, cardW / 2, cardH / 2)
        const offsetY = cardStyle.shadow.offsetY * scaleY
        const blur = cardStyle.shadow.blur * scaleX
        const spread = cardStyle.shadow.spread * scaleX
        const margin = blur + Math.abs(spread) + Math.abs(offsetY) + 2 * scaleX

        const qx = cardX - margin
        const qy = cardY - margin
        const qw = cardW + margin * 2
        const qh = cardH + margin * 2

        if (qx + qw <= 0 || qy + qh <= 0) return
        if (qx >= this.canvas.width || qy >= this.canvas.height) return

        gl.useProgram(this.shadowProgram)
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer)
        gl.enableVertexAttribArray(this.shadowAPos)
        gl.vertexAttribPointer(this.shadowAPos, 2, gl.FLOAT, false, 0, 0)
        gl.uniform2f(this.shadowUViewport, this.canvas.width, this.canvas.height)
        gl.uniform4f(this.shadowURect, qx, qy, qw, qh)
        gl.uniform2f(this.shadowUCardCenter, cardX + cardW / 2, cardY + cardH / 2)
        gl.uniform2f(this.shadowUCardHalf, cardW / 2, cardH / 2)
        gl.uniform1f(this.shadowURadius, radius)
        gl.uniform2f(this.shadowUOffset, 0, offsetY)
        gl.uniform1f(this.shadowUSpread, spread)
        gl.uniform1f(this.shadowUBlur, blur)
        gl.uniform4f(this.shadowUColor, 0, 0, 0, cardStyle.shadow.alpha * box.opacity)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    _drawBorder(cardStyle, box, canvasRect, scaleX, scaleY, accentColor)
    {
        if (!cardStyle.active) return

        const gl = this.gl
        const contentX = (box.left - canvasRect.left) * scaleX
        const contentY = (box.top - canvasRect.top) * scaleY
        const contentW = box.width * scaleX
        const contentH = box.height * scaleY
        if (contentW <= 0 || contentH <= 0) return

        const width = GALLERY_CARD_BORDER_WIDTH * scaleX
        const halfX = contentW / 2
        const halfY = contentH / 2
        const outerRadius = Math.min(GALLERY_CARD_RADIUS * scaleX, halfX + width, halfY + width)

        const qx = contentX - width - 1
        const qy = contentY - width - 1
        const qw = contentW + width * 2 + 2
        const qh = contentH + width * 2 + 2

        if (qx + qw <= 0 || qy + qh <= 0) return
        if (qx >= this.canvas.width || qy >= this.canvas.height) return

        gl.useProgram(this.borderProgram)
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer)
        gl.enableVertexAttribArray(this.borderAPos)
        gl.vertexAttribPointer(this.borderAPos, 2, gl.FLOAT, false, 0, 0)
        gl.uniform2f(this.borderUViewport, this.canvas.width, this.canvas.height)
        gl.uniform4f(this.borderURect, qx, qy, qw, qh)
        gl.uniform2f(this.borderUCenter, contentX + halfX, contentY + halfY)
        gl.uniform2f(this.borderUHalf, halfX, halfY)
        gl.uniform1f(this.borderUWidth, width)
        gl.uniform1f(this.borderUOuterRadius, outerRadius)
        gl.uniform4f(this.borderUColor, accentColor[0], accentColor[1], accentColor[2], accentColor[3] * box.opacity)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    _getLabelTexture(label, dpr)
    {
        const gl = this.gl
        const textKey = label.text + "\u0000" + label.commentText
        let entry = this.labelCache.get(label.key)

        if (entry && entry.textKey === textKey && entry.color === label.color && entry.dpr === dpr)
            return entry

        const built = galleryBuildLabelCanvas(label, dpr)
        if (!built)
        {
            if (entry && entry.texture) gl.deleteTexture(entry.texture)
            this.labelCache.delete(label.key)
            return null
        }

        const texture = this._uploadTexture(built.canvas)
        if (!texture) return null

        if (entry && entry.texture) gl.deleteTexture(entry.texture)
        entry = {
            texture: texture,
            width: built.width,
            height: built.height,
            textKey: textKey,
            color: label.color,
            dpr: dpr
        }
        this.labelCache.set(label.key, entry)
        return entry
    }

    _drawLabels(baseLeft, baseTop, canvasRect, scaleX, scaleY)
    {
        if (this.owner.zoom < GALLERY_FRAME_LABEL_MINZOOM) return
        const labels = this.owner.galleryLabels
        if (!labels || labels.length === 0) return

        const dpr = scaleX
        for (let i = 0; i < labels.length; i++)
        {
            const label = labels[i]
            const entry = this._getLabelTexture(label, dpr)
            if (!entry) continue

            const box = galleryLabelRenderBox(label, this.owner.zoom, baseLeft, baseTop)
            const x = (box.left - canvasRect.left) * scaleX
            const y = (box.top - canvasRect.top) * scaleY
            const width = entry.width * scaleX
            const height = entry.height * scaleY
            if (width <= 0 || height <= 0) continue
            if (x + width <= 0 || y + height <= 0) continue
            if (x >= this.canvas.width || y >= this.canvas.height) continue

            this._drawTexture(entry.texture, x, y, width, height, 1)
        }
    }

    render()
    {
        const gl = this.gl
        if (!gl || this.contextLost || !this.program || !this.shadowProgram || !this.borderProgram) return

        gl.clear(gl.COLOR_BUFFER_BIT)

        const canvasRect = this.canvas.getBoundingClientRect()
        if (canvasRect.width <= 0 || canvasRect.height <= 0) return

        const scaleX = this.canvas.width / canvasRect.width
        const scaleY = this.canvas.height / canvasRect.height
        const accentColor = galleryAccentColor()

        const modal = byId("gallery-modal")
        if (!modal) return
        const baseLeft = canvasRect.left - modal.scrollLeft
        const baseTop = canvasRect.top - modal.scrollTop

        for (let i = 0; i < this.entries.length; i++)
        {
            const entry = this.entries[i]
            const page = entry.page
            const box = this.owner.getPageRenderBox(page, baseLeft, baseTop)
            const cardStyle = galleryCardStyle(page, box)

            if (cardStyle) this._drawShadow(cardStyle, box, canvasRect, scaleX, scaleY)

            const x = (box.left - canvasRect.left) * scaleX
            const y = (box.top - canvasRect.top) * scaleY
            const width = box.width * scaleX
            const height = box.height * scaleY
            const visible = width > 0 && height > 0
                && x + width > 0 && y + height > 0
                && x < this.canvas.width && y < this.canvas.height

            const useFullTexture = this.owner.zoom >= GALLERY_FULL_IMAGE_ZOOM
            if (visible && useFullTexture) this._loadFullEntry(entry)

            const texture = useFullTexture && entry.fullTexture
                ? entry.fullTexture
                : entry.texture
            if (visible && texture)
                this._drawTexture(texture, x, y, width, height, box.opacity)

            if (cardStyle && cardStyle.active)
                this._drawBorder(cardStyle, box, canvasRect, scaleX, scaleY, accentColor)
        }

        this._drawLabels(baseLeft, baseTop, canvasRect, scaleX, scaleY)
        gl.flush()
    }
}

// Compatibility renderer used when WebGL texture uploads are blocked by the
// browser's origin rules (most commonly when the prototype is opened through
// file://). It uses the same entries and viewport-culling logic.
class GalleryCanvas2DRenderer
{
    constructor(owner, canvas, entries, entryByIndex)
    {
        this.owner = owner
        this.canvas = canvas
        this.ctx = canvas.getContext("2d", { alpha: true })
        this.entries = entries || []
        this.entryByIndex = entryByIndex || new Map()
        this.labelCanvasCache = new Map()
    }

    addPage(page)
    {
        let entry = this.entryByIndex.get(page.index)
        if (entry) return entry

        entry = {
            page: page,
            index: page.index,
            src: galleryPreviewSrc(page),
            fullSrc: galleryFullSrc(page),
            texture: null,
            loaded: false,
            failed: false,
            loading: false,
            image: null,
            fullTexture: null,
            fullLoaded: false,
            fullFailed: false,
            fullLoading: false,
            fullImage: null
        }

        this.entryByIndex.set(page.index, entry)
        this.entries.push(entry)
        this._loadEntry(entry)
        return entry
    }

    _loadEntry(entry)
    {
        if (entry.loaded || entry.loading || entry.failed) return

        entry.loading = true
        const image = new Image()
        entry.image = image

        image.onload = () =>
        {
            if (entry.image !== image) return
            entry.loading = false
            entry.loaded = true
            entry.failed = false
            this.owner._scheduleRender()
        }

        image.onerror = () =>
        {
            if (entry.image !== image) return
            entry.loading = false
            entry.failed = true
            console.warn("Gallery 2D: cannot load '" + entry.src + "'")
        }

        image.src = entry.src
    }

    _loadFullEntry(entry)
    {
        if (entry.fullLoaded || entry.fullLoading || entry.fullFailed) return

        if (entry.fullImage && entry.fullImage.complete && entry.fullImage.naturalWidth > 0)
        {
            entry.fullLoaded = true
            return
        }

        entry.fullLoading = true
        const image = new Image()
        entry.fullImage = image

        image.onload = () =>
        {
            if (entry.fullImage !== image) return
            entry.fullLoading = false
            entry.fullLoaded = true
            entry.fullFailed = false
            this.owner._scheduleRender()
        }

        image.onerror = () =>
        {
            if (entry.fullImage !== image) return
            entry.fullLoading = false
            entry.fullFailed = true
            console.warn("Gallery 2D: cannot load full image '" + entry.fullSrc + "'")
        }

        image.src = entry.fullSrc
    }

    setSize(width, height)
    {
        if (this.canvas.width !== width) this.canvas.width = width
        if (this.canvas.height !== height) this.canvas.height = height
    }

    _drawShadow(ctx, cardStyle, box, canvasRect, scaleX, scaleY)
    {
        const cssCard = cardStyle.card
        const cardX = (cssCard.left - canvasRect.left) * scaleX
        const cardY = (cssCard.top - canvasRect.top) * scaleY
        const cardW = cssCard.width * scaleX
        const cardH = cssCard.height * scaleY
        if (cardW <= 0 || cardH <= 0) return

        const radius = Math.min(cardStyle.radius * scaleX, cardW / 2, cardH / 2)
        const offsetY = cardStyle.shadow.offsetY * scaleY
        const blur = cardStyle.shadow.blur * scaleX
        // Canvas2D ignores the spread here; keeping the fill exactly inside the
        // card lets the even-odd clip hide the source shape and leave only its
        // shadow outside the card.
        const margin = blur * 2 + Math.abs(offsetY) + 2 * scaleX

        const qx = cardX - margin
        const qy = cardY - margin
        const qw = cardW + margin * 2
        const qh = cardH + margin * 2

        if (qx + qw <= 0 || qy + qh <= 0) return
        if (qx >= this.canvas.width || qy >= this.canvas.height) return

        ctx.save()
        ctx.globalAlpha = box.opacity
        ctx.beginPath()
        ctx.rect(qx, qy, qw, qh)
        galleryTraceRoundedRect(ctx, cardX, cardY, cardW, cardH, radius)
        ctx.clip("evenodd")

        ctx.shadowColor = "rgba(0, 0, 0, " + cardStyle.shadow.alpha + ")"
        ctx.shadowBlur = blur
        ctx.shadowOffsetX = 0
        ctx.shadowOffsetY = offsetY
        ctx.fillStyle = "rgba(0, 0, 0, 1)"
        ctx.beginPath()
        galleryTraceRoundedRect(ctx, cardX, cardY, cardW, cardH, radius)
        ctx.fill()
        ctx.restore()
    }

    _drawBorder(ctx, cardStyle, box, canvasRect, scaleX, scaleY, accentColor)
    {
        if (!cardStyle.active) return

        const cardX = (cardStyle.card.left - canvasRect.left) * scaleX
        const cardY = (cardStyle.card.top - canvasRect.top) * scaleY
        const cardW = cardStyle.card.width * scaleX
        const cardH = cardStyle.card.height * scaleY
        const contentX = (box.left - canvasRect.left) * scaleX
        const contentY = (box.top - canvasRect.top) * scaleY
        const contentW = box.width * scaleX
        const contentH = box.height * scaleY
        if (cardW <= 0 || cardH <= 0 || contentW <= 0 || contentH <= 0) return

        const width = GALLERY_CARD_BORDER_WIDTH * scaleX
        const outerRadius = Math.min(GALLERY_CARD_RADIUS * scaleX, cardW / 2, cardH / 2)
        const innerRadius = Math.max(0, outerRadius - width)

        if (cardX + cardW <= 0 || cardY + cardH <= 0) return
        if (cardX >= this.canvas.width || cardY >= this.canvas.height) return

        const color = "rgba("
            + Math.round(accentColor[0] * 255) + ", "
            + Math.round(accentColor[1] * 255) + ", "
            + Math.round(accentColor[2] * 255) + ", "
            + accentColor[3] + ")"

        ctx.save()
        ctx.globalAlpha = box.opacity
        ctx.fillStyle = color
        ctx.beginPath()
        galleryTraceRoundedRect(ctx, cardX, cardY, cardW, cardH, outerRadius)
        galleryTraceRoundedRect(ctx, contentX, contentY, contentW, contentH, innerRadius)
        ctx.fill("evenodd")
        ctx.restore()
    }

    _getLabelCanvas(label, dpr)
    {
        const textKey = label.text + "\u0000" + label.commentText
        let entry = this.labelCanvasCache.get(label.key)

        if (entry && entry.textKey === textKey && entry.color === label.color && entry.dpr === dpr)
            return entry

        const built = galleryBuildLabelCanvas(label, dpr)
        if (!built)
        {
            this.labelCanvasCache.delete(label.key)
            return null
        }

        entry = {
            canvas: built.canvas,
            width: built.width,
            height: built.height,
            textKey: textKey,
            color: label.color,
            dpr: dpr
        }
        this.labelCanvasCache.set(label.key, entry)
        return entry
    }

    _drawLabels(ctx, baseLeft, baseTop, canvasRect, scaleX, scaleY)
    {
        if (this.owner.zoom < GALLERY_FRAME_LABEL_MINZOOM) return
        const labels = this.owner.galleryLabels
        if (!labels || labels.length === 0) return

        const dpr = scaleX
        for (let i = 0; i < labels.length; i++)
        {
            const label = labels[i]
            const entry = this._getLabelCanvas(label, dpr)
            if (!entry) continue

            const box = galleryLabelRenderBox(label, this.owner.zoom, baseLeft, baseTop)
            const x = (box.left - canvasRect.left) * scaleX
            const y = (box.top - canvasRect.top) * scaleY
            const width = entry.width * scaleX
            const height = entry.height * scaleY
            if (width <= 0 || height <= 0) continue
            if (x + width <= 0 || y + height <= 0) continue
            if (x >= this.canvas.width || y >= this.canvas.height) continue

            ctx.drawImage(entry.canvas, x, y, width, height)
        }
    }

    render()
    {
        const ctx = this.ctx
        if (!ctx) return

        const canvasRect = this.canvas.getBoundingClientRect()
        if (canvasRect.width <= 0 || canvasRect.height <= 0) return

        const scaleX = this.canvas.width / canvasRect.width
        const scaleY = this.canvas.height / canvasRect.height
        const accentColor = galleryAccentColor()

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
        ctx.imageSmoothingEnabled = true
        if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high"

        const modal = byId("gallery-modal")
        if (!modal) return
        const baseLeft = canvasRect.left - modal.scrollLeft
        const baseTop = canvasRect.top - modal.scrollTop

        for (let i = 0; i < this.entries.length; i++)
        {
            const entry = this.entries[i]
            const page = entry.page
            const box = this.owner.getPageRenderBox(page, baseLeft, baseTop)
            const cardStyle = galleryCardStyle(page, box)

            if (cardStyle) this._drawShadow(ctx, cardStyle, box, canvasRect, scaleX, scaleY)

            const x = (box.left - canvasRect.left) * scaleX
            const y = (box.top - canvasRect.top) * scaleY
            const width = box.width * scaleX
            const height = box.height * scaleY
            const visible = width > 0 && height > 0
                && x + width > 0 && y + height > 0
                && x < this.canvas.width && y < this.canvas.height

            const useFullImage = this.owner.zoom >= GALLERY_FULL_IMAGE_ZOOM
            if (visible && useFullImage) this._loadFullEntry(entry)

            const fullImage = useFullImage ? entry.fullImage : null
            const image = (fullImage && fullImage.complete && fullImage.naturalWidth > 0)
                ? fullImage
                : entry.image
            const imageReady = image && image.complete && image.naturalWidth > 0

            if (visible && imageReady)
            {
                ctx.save()
                ctx.globalAlpha = box.opacity
                ctx.drawImage(image, x, y, width, height)
                ctx.restore()
            }

            if (cardStyle && cardStyle.active)
                this._drawBorder(ctx, cardStyle, box, canvasRect, scaleX, scaleY, accentColor)
        }

        this._drawLabels(ctx, baseLeft, baseTop, canvasRect, scaleX, scaleY)
        ctx.globalAlpha = 1
    }
}

class GalleryViewerLink
{
    constructor(index, link, spage, dpage)
    {
        this.index = index
        this.link = link
        this.spage = spage
        this.dpage = dpage
        //
        if (undefined == spage.slinks) spage.slinks = []
        if (undefined == dpage.dlinks) dpage.dlinks = []
        spage.slinks.push(this)
        dpage.dlinks.push(this)
        //
    }

    appendCode(svg, zoom, visible)
    {
        const page = this.spage
        const dpage = this.dpage
        const l = this.link
        //
        var lsx = l.rect.x + l.rect.width / 2 + page.globalLeft
        var lsy = l.rect.y + l.rect.height / 2 + page.globalTop
        //
        var ldx0 = dpage.globalLeft
        var ldx1 = dpage.globalLeft + dpage.width
        var ldy0 = dpage.globalTop
        var ldx = 0, ldy = 0, dc = 0
        // find the best target edge to connect with
        if (ldx0 > lsx)
        {
            ldx = ldx0
            ldy = ldy0 + dpage.height / 2
            lsx += l.rect.width / 2 // place start to hotspot right edge
            dc = 50
        } else if (lsx > ldx1)
        {
            ldx = ldx1
            ldy = ldy0 + dpage.height / 2
            lsx -= l.rect.width / 2 // place start to hotspot left edge
            dc = 50
        } else if (ldy0 > lsy)
        {
            lsy += l.rect.height / 2
            ldx = ldx0 + dpage.width / 2
            ldy = ldy0
            dc = 0
        } else
        {
            lsy -= l.rect.height / 2
            ldx = ldx0 + dpage.width / 2
            ldy = ldy0 + dpage.height
            dc = 0
        }
        //
        const path = document.createElementNS(svgNS, "path");
        //if (visible) path.setAttribute("display", "none");
        path.id = "l" + this.index;
        path.setAttribute("marker-end", "url(#arrow)")
        path.setAttribute("d", "M "
            + Math.round(lsx * zoom) + " "
            + Math.round(lsy * zoom) + " "
            + "q "
            + Math.round((ldx - lsx) / 2 * zoom) + " "
            + dc + " "
            + Math.round((ldx - lsx) * zoom) + " "
            + Math.round((ldy - lsy) * zoom) + " "
        );
        svg.appendChild(path);
        //
        const circle = document.createElementNS(svgNS, "circle");
        //if (visible) circle.setAttribute("display", "none");
        circle.id = "s" + this.index;
        circle.setAttribute("cx", Math.round(lsx * zoom));
        circle.setAttribute("cy", Math.round(lsy * zoom));
        circle.setAttribute("r", 3);
        svg.appendChild(circle);
    }
}

function handleWheel(e)
{
    if (e.ctrlKey)
    {
        e.preventDefault();
        //
        let newZoom = viewer.galleryViewer.zoom - e.deltaY / 1000
        viewer.galleryViewer.zoomChanged(newZoom, { x: e.clientX, y: e.clientY })

        //
        // Adjust zoom
        const zoomSelect = bySel("#gallery-modal #controls #zoomSelector");
        const customOption = zoomSelect.options[0]
        customOption.selected = true
        customOption.label = `${Math.round(viewer.galleryViewer.zoom * 100)}%`
        customOption.value = viewer.galleryViewer.zoom
        //        
    }
}


class GalleryViewer extends AbstractViewer
{
    constructor()
    {
        super()
        this.isSidebarChild = false
        this.blockMainNavigation = true
        this.enableTopNavigation = true
        this.links = null
        this.focusedPage = null
        this.lastCurrentPage = null
        //
        this.isLinksVisible = false
        if (window.localStorage.getItem("galleryIsLinkVisible") == "true") this.isLinksVisible = true
        bySel("#gallery-header #galleryShowLinks").checked = this.isLinksVisible;
        //
        this.zoom = 1
        this.zoomMode = ZOOM_MODE_OPT
        this.currentFullWidth = null
        this.searchInputFocused = false
        //
        this.galleryCanvas = null
        this.galleryRenderer = null
        this.webglRenderer = null
        this.searchOverlayLayer = null
        this.galleryLabels = []
        this.hoveredFramePage = null
        this.pointerOverCanvas = false
        this.lastPointer = null
        this.renderScheduled = false
        this.hoverAnimationRunning = false
        this.hoverAnimationUntil = 0
        this._onGalleryScroll = () =>
        {
            if (!this.visible) return
            this._scheduleRender()
            if (this.pointerOverCanvas && this.lastPointer)
                this._setHoveredFrame(this._hitTestGalleryFrame(this.lastPointer.x, this.lastPointer.y))
        }
        //
        this._initPages()
    }

    _initPages()
    {
        this.pages = story.pages
    }

    _initGalleryCanvas()
    {
        if (this.galleryRenderer) return

        const modal = byId("gallery-modal")
        if (!modal) return

        const canvas = document.createElement("canvas")
        canvas.id = "gallery-webgl"
        canvas.style.position = "fixed"
        canvas.style.left = "0px"
        canvas.style.top = "0px"
        canvas.style.width = "0px"
        canvas.style.height = "0px"
        canvas.style.zIndex = "1"
        canvas.style.pointerEvents = "auto"
        canvas.style.background = "transparent"
        canvas.style.display = "block"
        modal.appendChild(canvas)

        this.galleryCanvas = canvas
        this._attachCanvasInput(canvas)
        this.webglRenderer = new GalleryWebGLRenderer(this, canvas)
        this.galleryRenderer = this.webglRenderer
        modal.addEventListener("scroll", this._onGalleryScroll, { passive: true })

        if (!this.webglRenderer.gl || !this.webglRenderer.program
            || !this.webglRenderer.shadowProgram || !this.webglRenderer.borderProgram)
            this._enableCanvas2DFallback("WebGL is not available")
    }

    _attachCanvasInput(canvas)
    {
        if (canvas.dataset.galleryInputAttached === "1") return
        canvas.dataset.galleryInputAttached = "1"
        canvas.addEventListener("mouseenter", () => this.pointerOverCanvas = true)
        canvas.addEventListener("wheel", (event) => this._onGalleryCanvasWheel(event), { passive: false })
        canvas.addEventListener("mousemove", (event) => this._onGalleryCanvasMouseMove(event))
        canvas.addEventListener("mouseleave", () =>
        {
            this.pointerOverCanvas = false
            this.lastPointer = null
            this._setHoveredFrame(null)
        })
        canvas.addEventListener("click", (event) => this._onGalleryCanvasClick(event))
    }

    _onGalleryCanvasMouseMove(event)
    {
        this.lastPointer = { x: event.clientX, y: event.clientY }
        this._setHoveredFrame(this._hitTestGalleryFrame(event.clientX, event.clientY))
    }

    _onGalleryCanvasClick(event)
    {
        const page = this._hitTestGalleryFrame(event.clientX, event.clientY)
        if (page) this.selectPage(page.index)
    }

    _onGalleryCanvasWheel(event)
    {
        if (event.ctrlKey) return

        const modal = byId("gallery-modal")
        if (!modal) return

        let dx = event.deltaX
        let dy = event.deltaY
        if (event.deltaMode === 1)
        {
            dx *= 16
            dy *= 16
        } else if (event.deltaMode === 2)
        {
            dx *= modal.clientWidth
            dy *= modal.clientHeight
        }

        modal.scrollLeft += dx
        modal.scrollTop += dy
        event.preventDefault()
    }

    _setHoveredFrame(page)
    {
        if (this.hoveredFramePage === page) return

        const previous = this.hoveredFramePage
        this.hoveredFramePage = page

        if (previous) this.mouseLeavePage(previous.index)
        if (page) this.mouseEnterPage(page.index)
        if (this.galleryCanvas)
            this.galleryCanvas.style.cursor = page ? "pointer" : "default"
    }

    _hitTestGalleryFrame(clientX, clientY)
    {
        const modal = byId("gallery-modal")
        if (!modal || !this.galleryCanvas) return null

        const canvasRect = this.galleryCanvas.getBoundingClientRect()
        const baseLeft = canvasRect.left - modal.scrollLeft
        const baseTop = canvasRect.top - modal.scrollTop

        for (let i = this.pages.length - 1; i >= 0; i--)
        {
            const page = this.pages[i]
            if (!page.isFrame) continue

            const box = this.getPageRenderBox(page, baseLeft, baseTop, false)
            const border = box.active ? GALLERY_CARD_BORDER_WIDTH : 0
            if (clientX >= box.left - border && clientX <= box.left + box.width + border
                && clientY >= box.top - border && clientY <= box.top + box.height + border)
                return page
        }

        return null
    }

    _onWebGLTextureBlocked(error)
    {
        this._enableCanvas2DFallback("WebGL texture upload is blocked")
    }

    _enableCanvas2DFallback(reason)
    {
        if (this.galleryRenderer !== this.webglRenderer) return

        const modal = byId("gallery-modal")
        if (!modal) return

        if (reason) console.info("Gallery: using Canvas2D fallback (" + reason + ")")

        // Hide the WebGL canvas and render the same entries with a 2D canvas.
        if (this.webglRenderer && this.webglRenderer.canvas)
            this.webglRenderer.canvas.style.display = "none"

        const canvas = document.createElement("canvas")
        canvas.id = "gallery-canvas2d"
        canvas.style.position = "fixed"
        canvas.style.left = "0px"
        canvas.style.top = "0px"
        canvas.style.width = "0px"
        canvas.style.height = "0px"
        canvas.style.zIndex = "1"
        canvas.style.pointerEvents = "auto"
        canvas.style.background = "transparent"
        canvas.style.display = "block"
        modal.appendChild(canvas)
        this._attachCanvasInput(canvas)

        const renderer = new GalleryCanvas2DRenderer(
            this,
            canvas,
            this.webglRenderer.entries,
            this.webglRenderer.entryByIndex
        )

        this.galleryCanvas = canvas
        this.galleryRenderer = renderer
        this._scheduleRender()
    }

    _scheduleRender()
    {
        if (this.renderScheduled) return
        this.renderScheduled = true
        requestAnimationFrame(() =>
        {
            this.renderScheduled = false
            this._renderGalleryCanvas()
        })
    }

    // All page boxes are computed from the stored layout coordinates. Frame
    // hit testing is done on the canvas, so no per-frame DOM wrapper is needed.
    getPageRenderBox(page, baseLeft, baseTop, includeHover = true)
    {
        const zoom = this.zoom
        let left = baseLeft + Math.round(page.globalLeft * zoom + GALLERY_LEFTRIGH_MARGIN)
        let top = baseTop + Math.round(page.globalTop * zoom + GALLERY_TOP_MARGIN)
        const width = Math.round(page.width * zoom)
        const height = Math.round(page.height * zoom)
        const active = page.isFrame && page === viewer.currentPage

        // The old content-box active border shifted the content by 3px.
        if (active)
        {
            left += GALLERY_CARD_BORDER_WIDTH
            top += GALLERY_CARD_BORDER_WIDTH
        }

        if (includeHover && page.isFrame)
            top -= 2 * galleryPageHoverMix(page)

        return {
            left: left,
            top: top,
            width: width,
            height: height,
            active: active,
            opacity: page.visibleInGallery === false ? 0.2 : 1
        }
    }

    _renderGalleryCanvas()
    {
        if (!this.galleryRenderer || !this.visible) return
        const modal = byId("gallery-modal")
        if (!modal) return

        const cssWidth = modal.clientWidth
        const cssHeight = modal.clientHeight
        if (cssWidth <= 0 || cssHeight <= 0) return

        const modalRect = modal.getBoundingClientRect()
        const canvas = this.galleryCanvas

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const width = Math.max(1, Math.round(cssWidth * dpr))
        const height = Math.max(1, Math.round(cssHeight * dpr))

        if (canvas.style.left !== modalRect.left + "px") canvas.style.left = modalRect.left + "px"
        if (canvas.style.top !== modalRect.top + "px") canvas.style.top = modalRect.top + "px"
        if (canvas.style.width !== cssWidth + "px") canvas.style.width = cssWidth + "px"
        if (canvas.style.height !== cssHeight + "px") canvas.style.height = cssHeight + "px"

        this.galleryRenderer.setSize(width, height)
        this.galleryRenderer.render()
    }

    _setPageHoverState(index, hovered)
    {
        const page = story.pages[index]
        if (!page || !page.isFrame) return

        const now = performance.now()
        page.galleryHoverFrom = galleryPageHoverMix(page, now)
        page.galleryHoverTarget = hovered ? 1 : 0
        page.galleryHoverStart = now
    }

    _resetPageHoverStates()
    {
        this.pages.forEach(function (page)
        {
            page.galleryHoverTarget = 0
            page.galleryHoverFrom = 0
            page.galleryHoverStart = null
        })
    }

    _startHoverAnimation()
    {
        // Frames lift by 2px while the shadow grows (240ms). Repaint while
        // that animation is running so the preview stays glued to its card.
        this.hoverAnimationUntil = performance.now() + 300
        if (this.hoverAnimationRunning) return
        this.hoverAnimationRunning = true

        const step = () =>
        {
            if (!this.visible || performance.now() >= this.hoverAnimationUntil)
            {
                this.hoverAnimationRunning = false
                return
            }
            this._scheduleRender()
            requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
    }

    _initSearchOverlayLayer()
    {
        if (!this.searchOverlayLayer)
        {
            const layer = document.createElement("div")
            layer.id = "gallery-search-overlays"
            layer.style.position = "absolute"
            layer.style.left = "0px"
            layer.style.top = "0px"
            layer.style.width = "0px"
            layer.style.height = "0px"
            layer.style.zIndex = "2"
            layer.style.pointerEvents = "none"
            this.searchOverlayLayer = layer
        }
        // Keep the layer after all page wrappers so it paints above the
        // WebGL canvas and above frame wrappers.
        this.divGrid.appendChild(this.searchOverlayLayer)
    }

    initialize(force = false)
    {
        if (!force && this.inited) return

        this.divGrid = document.querySelector("#gallery #grid")

        this._initGalleryCanvas()

        this.buildContent()
        this._initSearchOverlayLayer()

        // Load page comment counters
        if (viewer.commentsViewer)
        {
            var formData = new FormData();
            viewer.commentsViewer.askCommentCounters(function ()
            {
                var result = JSON.parse(this.responseText);
                //
                if ("ok" == result.status)
                {
                    viewer.galleryViewer._updateCommentCounters(result.data)
                } else
                {
                    console.log(result.message);
                }
                return
            })
        }

        //update info
        document.querySelector("#gallery-header-container #info #title").innerHTML = story.docName
        document.querySelector("#gallery-header-container #info #frames").innerHTML = this.pages.length + " frames";
        //
        this.inited = true

        // Position content
        this.reShow()
    }

    reShow()
    {
        this.calcNodePositions()
        this.positionScene()
        this.positionContent()
        this._scheduleRender()
    }

    _updateCommentCounters(pagesInfo)
    {
        let changed = false

        this.pages.forEach(function (page)
        {
            const label = page.galleryLabel
            if (!label) return

            const pageInfo = pagesInfo[page.getHash()]
            if (!pageInfo) return

            let text = ""
            if (pageInfo['commentsTotal'] != 0) text = "(" + pageInfo['commentsTotal'] + " comments)"

            page.galleryCommentText = text
            if (label.commentText !== text)
            {
                label.commentText = text
                changed = true
            }
        }, this);

        if (changed) this._scheduleRender()
    }

    handleKeyDown(event)
    {

        // Key "ESC"
        if (27 == event.which)
            this.toggle()
        // Ctl and Key "+" increase zoom
        else if (187 == event.which && event.metaKey)
            this.changeZoom(true)
        else if (189 == event.which && event.metaKey)
            this.changeZoom(false)
        // Key "G" activates/deactivates Symbol Viewer
        else if (!this.searchInputFocused && 71 == event.which && !event.metaKey)

            this.toggle()
        else if (this.searchInputFocused)
        {
            return true
        }
        // Key "L"
        else if (76 == event.which)
        {
            byId("galleryShowLinks").click()
        } else if (77 == event.which)        
        {
            return super.handleKeyDown(event)
        }

        event.preventDefault()
        return true
    }

    changeZoom(positive)
    {
        const newZoom = this.zoom + (positive ? 0.1 : -0.1)
        this.zoomChanged(newZoom)
    }

    _getZoomAnchor(anchor)
    {
        if (anchor) return anchor
        if (this.pointerOverCanvas && this.lastPointer) return this.lastPointer

        const modal = byId("gallery-modal")
        if (!modal) return { x: 0, y: 0 }
        const rect = modal.getBoundingClientRect()
        return {
            x: rect.left + modal.clientWidth / 2,
            y: rect.top + modal.clientHeight / 2
        }
    }

    zoomChanged(zoomValue, anchor = null)
    {
        const modal = byId("gallery-modal")
        if (!modal) return

        const anchorPoint = this._getZoomAnchor(anchor)
        const modalRect = modal.getBoundingClientRect()
        const oldZoom = this.zoom
        const contentX = (anchorPoint.x - modalRect.left + modal.scrollLeft - GALLERY_LEFTRIGH_MARGIN) / oldZoom
        const contentY = (anchorPoint.y - modalRect.top + modal.scrollTop - GALLERY_TOP_MARGIN) / oldZoom

        let newZoom
        if (zoomValue === ZOOM_MODE_OPT)
        {
            newZoom = this._calcOptZoom()
            this.zoomMode = zoomValue
        } else
        {
            newZoom = parseFloat(zoomValue)
            if (!isFinite(newZoom)) return
            if (newZoom < GALLERY_MIN_ZOOM) newZoom = GALLERY_MIN_ZOOM
            if (newZoom > GALLERY_MAX_ZOOM) newZoom = GALLERY_MAX_ZOOM
            this.zoomMode = ""
        }

        this.zoom = newZoom
        this.reShow()

        // Keep the same scene point under the cursor after zooming.
        modal.scrollLeft = contentX * newZoom + GALLERY_LEFTRIGH_MARGIN - (anchorPoint.x - modalRect.left)
        modal.scrollTop = contentY * newZoom + GALLERY_TOP_MARGIN - (anchorPoint.y - modalRect.top)
        this._scheduleRender()
    }

    viewerResized()
    {
        this.reShow()
    }

    handleKeyDownWhileInactive(event)
    {

        if (71 == event.which && !event.metaKey)
        { // g
            // Key "G" activates Symbol Viewer
            this.toggle()
        } else
        {
            return super.handleKeyDownWhileInactive(event)
        }

        event.preventDefault()
        return true
    }

    // Calling from UI
    showLinks(visible)
    {
        window.localStorage.setItem("galleryIsLinkVisible", visible)
        this.isLinksVisible = visible
        this._showHideLinks(visible ? null : false)
    }


    _showSelf()
    {
        if (!this.inited || this.currentFullWidth != viewer.fullWidth) this.initialize(true)

        showEl(byId('gallery-modal'));

        byId('searchInput').addEventListener("focusin", function ()
        {
            viewer.galleryViewer.searchInputFocused = true
        })
        byId('searchInput').addEventListener("focusout", function ()
        {
            viewer.galleryViewer.searchInputFocused = false
        })
        //$('#searchInput').focus()

        document.addEventListener(
            "wheel", handleWheel,
            {
                passive: false
            }
        );


        super._showSelf()

        // Redraw search results
        this.onSearchInputChange()
        viewer.refresh_url(viewer.currentPage, "", false)

        this._markCurrentPage()
        this._scheduleRender()

    }

    _hideSelf()
    {
        document.removeEventListener("wheel", handleWheel)
        //
        hideEl(byId("gallery-modal"))
        super._hideSelf()
        if (this.hoveredFramePage)
        {
            this.mouseLeavePage(this.hoveredFramePage.index)
            this.hoveredFramePage = null
        }
        if (this.galleryCanvas) this.galleryCanvas.style.cursor = "default"
        this.pointerOverCanvas = false
        this.lastPointer = null
        this._resetPageHoverStates()
        viewer.refresh_url(viewer.currentPage, "", false)
    }

    _markCurrentPage()
    {
        this.lastCurrentPage = viewer.currentPage
    }


    buildContent()
    {
        this.galleryLabels = []
        story.groups.forEach(function (group)
        {
            this.buildContent_Group(group)
            group.sections.forEach(section => this.buildContent_Section(section, group))
            group.pages.forEach(page => this.buildContent_Page(page, group))
        }, this);
        //this._buildLinks()
    }

    buildContent_Group(group)
    {
        var divGroup = document.createElement("div");
        divGroup.id = "g" + group.index;
        divGroup.style.left = "0px";
        divGroup.style.top = "0px";
        divGroup.style.width = "200%";
        divGroup.style.height = "0px";
        if (story.galleryPageColorsEnabled) divGroup.style.background = group.backColor;
        group.div = divGroup

        this.divGrid.appendChild(group.div)

        // find group pages
        const pages = this.pages.filter(s => s.groupIndex == group.index)
        group.pages = pages
    }

    buildContent_Section(section, group)
    {
        const label = {
            key: "s" + section.index,
            source: section,
            text: section.name || "",
            commentText: "",
            color: invertColor(section.backColor),
            page: null,
            section: section
        }
        section.label = label
        this.galleryLabels.push(label)

        // Show frame itself
        {
            var div = document.createElement("div");
            div.style.left = "0px";
            div.style.top = "0px";
            div.style.width = "0px";
            div.style.height = "0px";
            div.className = "galleryArtboardAbs";
            div.style.background = section.backColor;
            div.style.zIndex = "0";
            div.id = "s" + section.index;

            this.divGrid.appendChild(div);
            section.div = div
        }

    }

    buildContent_Page(page, group)
    {
        let y = page.globalTop

        // Frame labels are rendered as WebGL textures, so no label DOM is
        // created. Non-frame items have no label.
        if (page.isFrame)
        {
            const label = {
                key: "p" + page.index,
                source: page,
                text: page.title || "",
                commentText: page.galleryCommentText || "",
                color: invertColor(group.backColor),
                page: page,
                section: null
            }
            page.galleryLabel = label
            this.galleryLabels.push(label)
        } else
        {
            page.galleryLabel = null
        }

        page.galleryHoverTarget = 0
        page.galleryHoverFrom = 0
        page.galleryHoverStart = null

        // Every page is drawn from coordinates; there are no per-page hit
        // wrappers anymore. Frame hit testing happens on the canvas.
        page.div = null

        if (this.galleryRenderer) this.galleryRenderer.addPage(page)
    }

    calcNodePositions()
    {
        // find maximum width of page with frames
        this.maxGroupWidth = null
        let y = 0

        story.groups.forEach(function (group)
        {
            if (group.pages.length == 0) return
            ///
            let groupLocLeft = null, groupLocRight = null, groupLocTop = null, groupLocBottom = null
            //
            function _scan(page, group)
            {
                page.group = group
                page.slinks = []
                page.dlinks = []
                // add label height to page height
                //
                if (null == groupLocTop || page.y < groupLocTop) groupLocTop = page.y
                if (null == groupLocLeft || page.x < groupLocLeft) groupLocLeft = page.x
                if (null == groupLocRight || (page.x + page.width) > groupLocRight) groupLocRight = page.x + page.width
                if (null == groupLocBottom || (page.y + page.height) > groupLocBottom) groupLocBottom = page.y + page.height
                //             
            }
            group.pages.forEach(_scan, this);
            group.sections.forEach(_scan, this);
            // 
            group.localTop = groupLocTop
            group.height = groupLocBottom - groupLocTop + GALLERY_GROUP_VMARGIN * 2
            group.localLeft = groupLocLeft
            group.localRight = groupLocRight
            ////            
            ////
            const groupLocWidth = groupLocRight - groupLocLeft
            if (null == this.maxGroupWidth || groupLocWidth > this.maxGroupWidth) this.maxGroupWidth = groupLocWidth
            //
            group.globTop = y
            y += group.height
        }, this);

        // Calculate zoom to fit max width
        if (this.zoomMode == ZOOM_MODE_OPT)
        {
            this.zoom = this._calcOptZoom()
        }
        this.currentFullWidth = viewer.fullWidth

        // show pages using their coordinates and current zoom
        y = 0
        this.fullHeight = 0

        story.groups.forEach(function (group)
        {
            if (group.pages.length == 0) return
            function _calc(page)
            {
                page.globalTop = group.globTop - group.localTop + page.y + GALLERY_GROUP_VMARGIN
                page.globalLeft = page.x - group.localLeft
            }
            //// show pages
            group.sections.forEach(section => _calc(section));
            group.pages.forEach(page => _calc(page));
            //
            this.fullHeight += group.height
            //
            y += group.height // + groupSpace + groupTitleHeight + 30
        }, this);
    }

    _calcOptZoom()
    {
        let zoom = (viewer.fullWidth - GALLERY_LEFTRIGH_MARGIN * 2) / this.maxGroupWidth
        //if (zoom < 0.05) zoom = 0.05
        if (zoom > 0.6) zoom = 0.6
        return zoom
    }


    positionScene()
    {
        const groupsFullWidth = this.maxGroupWidth * this.zoom;
        const sceneWidth = groupsFullWidth < viewer.fullWidth ? viewer.fullWidth : groupsFullWidth;
        this.divGrid.style.width = (sceneWidth + GALLERY_LEFTRIGH_MARGIN * 2) + "px";
    }


    positionContent()
    {
        story.groups.forEach(function (group)
        {
            this.positionContent_Group(group)
            group.sections.forEach(section => this.positionContent_Page(section))
            group.pages.forEach(page => this.positionContent_Page(page))
        }, this);
        this._buildLinks()
    }

    positionContent_Group(group)
    {
        group.div.style.top = this._posToStyleValue(group.globTop - 1, GALLERY_TOP_MARGIN)
        group.div.style.height = this._posToStyleValue(group.height + 2)
    }

    positionContent_Page(page)
    {
        // position frame itself
        if (page.div)
        {
            page.div.style.left = this._posToStyleValue(page.globalLeft, GALLERY_LEFTRIGH_MARGIN)
            page.div.style.top = this._posToStyleValue(page.globalTop, GALLERY_TOP_MARGIN)
            page.div.style.width = this._posToStyleValue(page.width)
            page.div.style.height = this._posToStyleValue(page.height)
        }
    }


    selectPage(index)
    {
        this.hide()
        viewer.goToPage(index, this.actualSearchText)
    }

    mouseEnterPage(index)
    {
        this._setPageHoverState(index, true)
        this._startHoverAnimation()
        if (this.isLinksVisible) return
        //
        if (this.focusedPage) this.focusedPage.showHideGalleryLinks(false)
        const page = story.pages[index]
        page.showHideGalleryLinks(true)
        this.focusedPage = page
    }

    mouseLeavePage(index)
    {
        this._setPageHoverState(index, false)
        this._startHoverAnimation()
        if (this.isLinksVisible) return
        //
        if (this.focusedPage) this.focusedPage.showHideGalleryLinks(false)
    }


    _valueToStyle(styleName, v, absDelta = 0)
    {
        return styleName + ": " + Math.round(v * this.zoom + absDelta) + "px;"
    }
    _posToStyleValue(pos, absDelta = 0)
    {
        return Math.round(pos * this.zoom + absDelta) + "px"
    }

    _showHideLinks(show)
    {
        this._buildLinks()
    }


    _buildLinks()
    {
        const finalWidth = this.maxGroupWidth
        let finalHeight = this.fullHeight
        //drop old scene
        const old = document.getElementById("links_svg")
        if (old) old.remove()
        if (!this.isLinksVisible) return
        // build scene        
        const svg = document.createElementNS(svgNS, "svg");
        svg.id = "links_svg";
        svg.setAttribute("width", Math.abs(Math.round(finalWidth * this.zoom)));
        svg.setAttribute("height", Math.abs(Math.round(finalHeight * this.zoom)));

        const defs = document.createElementNS(svgNS, "defs");
        svg.appendChild(defs);

        const marker = document.createElementNS(svgNS, "marker");
        marker.id = "arrow";
        marker.setAttribute("viewBox", "0 0 10 10");
        marker.setAttribute("refX", 5);
        marker.setAttribute("refY", 5);
        marker.setAttribute("markerWidth", 6);
        marker.setAttribute("markerHeight", 6);
        marker.setAttribute("fill", "#F89000");
        marker.setAttribute("orient", "auto");
        defs.appendChild(marker);

        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
        path.setAttribute("fill", "#F89000");
        svg.appendChild(path);

        //
        let indexCounter = 0
        this.links = []
        //
        this.pages.forEach(function (page)
        {
            page.links.forEach(function (frameLink)
            {
                /// Show links to other pages
                frameLink.reactions.forEach(function (l)
                {
                    // valide destination page
                    if (l.frameIndex == page.index) return
                    const dpage = story.pages[l.frameIndex]
                    if (!dpage || "external" == dpage.type) return
                    // build SVG coode for the link
                    const link = new GalleryViewerLink(indexCounter++, frameLink, page, dpage)
                    link.appendCode(svg, this.zoom, this.isLinksVisible)
                    this.links.push(link)
                }, this)
            }, this)
        }, this)

        this.divGrid.appendChild(svg)
    }

    //Search page in gallery by page name
    onSearchInputChange()
    {
        var keyword = byId("searchInput").value.toLowerCase().trim()
        if (undefined == this.actualSearchText && "" == keyword) return

        var foundScreenAmount = 0;

        if (this.searchOverlayLayer)
            this.searchOverlayLayer.innerHTML = "";

        this.pages.forEach(function (page)
        {
            const title = page.title.toLowerCase().trim()
            let visible = keyword == ''
            let foundTextLayers = []

            // Search in artboard title and image name            
            if (keyword != '')
            {
                visible = title.includes(keyword) || page.image.includes(keyword)

                // Search in text layers                
                page.findTextLayersByText(keyword, foundTextLayers)
                if (foundTextLayers.length > 0)
                {
                    visible = true
                }
                //
            }

            if (visible) foundScreenAmount++
            page.visibleInGallery = visible

            if (visible && foundTextLayers.length > 0 && viewer.galleryViewer.searchOverlayLayer)
            {
                const zoom = viewer.galleryViewer.zoom
                let offsetX = Math.round(page.globalLeft * zoom + GALLERY_LEFTRIGH_MARGIN)
                let offsetY = Math.round(page.globalTop * zoom + GALLERY_TOP_MARGIN)
                if (page.isFrame && page === viewer.currentPage)
                {
                    offsetX += GALLERY_CARD_BORDER_WIDTH
                    offsetY += GALLERY_CARD_BORDER_WIDTH
                }

                foundTextLayers.forEach(function (l)
                {
                    viewer.galleryViewer._findTextShowElement(
                        page, l, viewer.galleryViewer.searchOverlayLayer, offsetX, offsetY
                    )
                })
            }
        });

        // Final procedures
        this.actualSearchText = keyword != '' ? keyword : undefined
        viewer.galleryViewer._showHideLinks()

        //load amount of pages to gallery title
        bySel("#gallery-header-container #info #frames").innerHTML = foundScreenAmount + " frames"
        this._scheduleRender()
    }

    _findTextShowElement(page, l, container, offsetX = 0, offsetY = 0)
    {
        const isFocused = true
        const padding = isFocused ? 2 : 0
        const zoom = this.zoom;

        let x = offsetX + l.x * zoom
        let y = offsetY + l.y * zoom

        // show layer border
        const elemDiv = document.createElement("div");
        elemDiv.className = isFocused ? "searchFocusedResultDiv" : "searchResultDiv";
        elemDiv.style.left = x + "px";
        elemDiv.style.top = y + "px";
        elemDiv.style.width = (l.w * zoom + padding * 2) + "px";
        elemDiv.style.height = (l.h * zoom + padding * 2) + "px";

        container.appendChild(elemDiv);
    }

}
