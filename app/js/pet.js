// Drawn portraits for the demo animals. Built from their own coat, ears and age, so no real animal's photo is used.
const COATS = {
  ginger: ['#D98236', '#F3D9B8'], black: ['#3A3134', '#7A6C70'], white: ['#EFE9E4', '#FFFFFF'], brown: ['#8A5A3C', '#D9B594'],
  cream: ['#E4C48F', '#FBEFD8'], grey: ['#8F8A8C', '#D9D5D6'], tabby: ['#A08562', '#E5D6BF'],
};
export const COAT_NAMES = Object.keys(COATS);
const GROUND = ['#F3B9C6', '#BFDCC9', '#F6C9A6', '#F7DC6F'];

// The head alone, on a 120 x 120 sheet centred near (60, 60). The cone and the square portrait both use it.
export const groundOf = (p) => GROUND[[...(p.name || 'x')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % GROUND.length];
// mood: 'cross' while the cone is on and the animal minds it, 'happy' once it is off.
const photoOf = (p) => (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.photo || '') ? p.photo : ''); // only a picture made in this browser
export function head(p, mood = '') {
  if (photoOf(p)) return `<clipPath id="facecut"><circle cx="60" cy="58" r="46.5"/></clipPath><image href="${photoOf(p)}" x="13.5" y="11.5" width="93" height="93" preserveAspectRatio="xMidYMid slice" clip-path="url(#facecut)"/>`;
  const [c, light] = COATS[p.coat] || COATS.brown;
  const dark = p.coat === 'black' ? '#1D1618' : '#33232A';
  const eye = p.age < 6 ? 7.2 : 5.8;
  const grey = p.age > 72;
  const cat = p.species === 'cat';
  const ears = cat
    ? `<path d="M26 46 24 14 50 30Z M94 46 96 14 70 30Z" fill="${c}"/><path d="M31 38 30 23 43 31Z M89 38 90 23 77 31Z" fill="#E9A3AE"/>`
    : p.ears === 'up'
      ? `<path d="M28 48 22 12 52 28Z M92 48 98 12 68 28Z" fill="${c}"/><path d="M31 38 28 22 43 30Z M89 38 92 22 77 30Z" fill="${light}"/>`
      : p.ears === 'one' // one up, one folded over, as street dogs often have
        ? `<path d="M28 48 20 9 53 28Z" fill="${c}"/><path d="M31 38 27 20 43 30Z" fill="${light}"/><path d="M93 50 97 24 67 28Z" fill="${c}"/><path d="M97 21 66 27Q77 48 102 48 105 33 97 21Z" fill="${c}"/><path d="M97 21 66 27Q77 48 102 48 105 33 97 21Z" fill="${dark}" opacity=".45"/>`
      : `<path d="M34 30C14 28 10 58 18 74 28 78 36 62 38 48Z M86 30c20-2 24 28 16 44-10 4-18-12-20-26Z" fill="${dark}" opacity=".85"/>`;
  const face = cat
    ? `<ellipse cx="60" cy="60" rx="37" ry="33" fill="${c}"/><ellipse cx="60" cy="73" rx="17" ry="12" fill="${light}"/>
       ${p.coat === 'tabby' || p.coat === 'ginger' ? `<path d="M60 29v12M50 31l2 9M70 31l-2 9" stroke="${dark}" stroke-width="3.4" stroke-linecap="round" opacity=".45"/>` : ''}
       <path d="M22 66l17 3M22 76l17-2M98 66l-17 3M98 76l-17-2" stroke="${dark}" stroke-width="1.4" stroke-linecap="round" opacity=".5"/>`
    : `<path d="M60 24c24 0 35 17 34 37-1 24-16 39-34 39S27 85 26 61c-1-20 10-37 34-37Z" fill="${c}"/>
       <path d="M60 57c13 0 22 10 22 23S72 100 60 100 38 93 38 80s9-23 22-23Z" fill="${light}"/>`;
  const greyed = grey ? `<path d="M46 47q6-4 11 0M63 47q6-4 11 0" stroke="#F3EEEC" stroke-width="3" fill="none" stroke-linecap="round"/>` : '';
  const nose = cat ? `<path d="M55 68h10l-5 6Z" fill="${dark}"/>` : `<path d="M49 66q11-6 22 0 1 8-11 13-12-5-11-13Z" fill="${dark}"/><path d="M54 66.500q3-1.600 6-1.500" stroke="#fff" stroke-width="1.800" stroke-linecap="round" fill="none" opacity=".55"/>`;
  const rest = mood === 'rest', my = cat ? 74 : 79, line = `stroke="${dark}" stroke-width="2.200" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const mouth = mood === 'happy' ? (cat ? `<path d="M60 74v3" ${line}/><path d="M51 76q9 4 18 0-1 11-9 11t-9-11Z" fill="${dark}"/><path d="M55 83q5-3 10 0-2 4-5 4t-5-4Z" fill="#E68A9B"/>`
      : `<path d="M60 79v5" ${line}/><path d="M45 82q15 6 30 0-1 16-15 16T45 82Z" fill="${dark}"/><path d="M52 91q8-5 16 0v8q-2 6-8 6t-8-6Z" fill="#E68A9B"/><path d="M60 92v8" stroke="#C4657A" stroke-width="1.600" stroke-linecap="round"/>`)
    : mood === 'cross' ? `<path d="M60 ${my}v4M50 ${my + 9}q4-5 10-5t10 5" ${line}/>` : rest ? `<path d="M60 ${my}v5M54 ${my + 5}h12" ${line}/>` : `<path d="M60 ${my}v4q-6 6-11 1M60 ${my + 4}q6 6 11 1" ${line}/>`;
  const lids = mood === 'cross' ? `<path d="M38 47 55 54.500V48Z M82 47 65 54.500V48Z" fill="${c}"/><path d="M38 47.500 54.500 54.500M82 47.500 65.500 54.500" stroke="${dark}" stroke-width="3" stroke-linecap="round"/>` : '';
  const patch = p.injured ? `<path d="M72 27 92 44" stroke="#FFFDFB" stroke-width="9" stroke-linecap="round"/><path d="M79 30v8M75 34h8" stroke="#A8283F" stroke-width="2"/>` : '';
  return `${cat ? ears + face : face + ears}
    ${rest ? `<path d="M39 57q7 4 14 0M67 57q7 4 14 0" ${line}/>` : ''}<g class="eyes"${rest ? ' opacity="0"' : ''}><circle cx="46" cy="56" r="${eye}" fill="${dark}"/><circle cx="74" cy="56" r="${eye}" fill="${dark}"/>
    <circle cx="48" cy="54" r="2" fill="#fff"/><circle cx="76" cy="54" r="2" fill="#fff"/></g>${lids}${mood === 'cross' ? '' : greyed}${nose}${mouth}${patch}`;
}
export const drawingOf = (p) => `${photoOf(p) ? 'Photo' : 'Drawing'} of ${p.name || 'the animal'}, a ${p.coat || ''} ${p.species === 'cat' ? 'cat' : 'dog'}`.replace(/[<>"&]/g, '');
export function portrait(p, cls = 'portrait', cone = false, mood = '') {
  const c = (COATS[p.coat] || COATS.brown)[0];
  return `<svg class="${cls}" viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${drawingOf(p)}${cone ? ', wearing a cone' : ''}">
    <rect width="120" height="120" fill="${groundOf(p)}"/>
    ${cone ? `<circle cx="60" cy="62" r="55" fill="#fff" stroke="#3A0C1E" stroke-width="2.5"/><circle cx="60" cy="62" r="32" fill="#E9DFDC"/><g transform="translate(60 62) scale(.74) translate(-60 -60)">${head(p, mood)}</g><path d="M60 7v23" stroke="#3A0C1E" stroke-width="2" opacity=".5"/>`
    : photoOf(p) ? `<image href="${photoOf(p)}" width="120" height="120" preserveAspectRatio="xMidYMid slice"/>` : `<path d="M24 120c2-20 16-28 36-28s34 8 36 28Z" fill="${c}"/>${head(p, mood)}`}</svg>`;
}
