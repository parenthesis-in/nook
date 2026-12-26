/* Nook wallpaper directory data + client-side filtering + gallery lightbox. */
(() => {
  'use strict';

  const root = document.documentElement.dataset.root || './';
  const assetUrl = (path) => `${root}${path}`;

  const categories = [
    'All',
    'Nature',
    'Minimal',
    'Abstract',
    'Architecture',
    'Space',
    'Anime',
    'Photography',
    'Landscape',
    'Dark Wallpapers',
    'Seasonal',
  ];

  const sources = [
    {
      id: 'unsplash',
      name: 'Unsplash',
      url: 'https://unsplash.com/',
      description:
        'High-resolution photography across nature, architecture, interiors and abstract scenes. Many photos are free under the Unsplash License, with paid Unsplash+ options as well.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Architecture', 'Photography', 'Landscape', 'Seasonal'],
      pricing: 'Free + paid',
      pricingGroup: 'mixed',
      platforms: ['Desktop', 'Mobile'],
      featured: true,
      thumbnail: 'assets/images/sources/unsplash.svg',
      favicon: 'assets/icons/sources/unsplash.png',
    },
    {
      id: 'pexels',
      name: 'Pexels',
      url: 'https://www.pexels.com/',
      description:
        'Free stock photos and videos from a global community of photographers. A reliable place for clean landscapes, textures and everyday scenes.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Photography', 'Landscape', 'Seasonal'],
      pricing: 'Free',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: true,
      thumbnail: 'assets/images/sources/pexels.svg',
      favicon: 'assets/icons/sources/pexels.png',
    },
    {
      id: 'pixabay',
      name: 'Pixabay',
      url: 'https://pixabay.com/',
      description:
        'Free photos, illustrations, vectors and videos released under the Pixabay Content License. Useful for seasonal scenes, illustrations and abstract backgrounds.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Photography', 'Landscape', 'Seasonal'],
      pricing: 'Free',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/pixabay.svg',
      favicon: 'assets/icons/sources/pixabay.png',
    },
    {
      id: 'wallhaven',
      name: 'Wallhaven',
      url: 'https://wallhaven.cc/',
      description:
        'A large community wallpaper library with detailed resolution, colour and tag filters. Especially strong for anime, abstract, space and dark wallpapers.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Architecture', 'Space', 'Anime', 'Photography', 'Landscape', 'Dark Wallpapers', 'Seasonal'],
      pricing: 'Free',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: true,
      thumbnail: 'assets/images/sources/wallhaven.svg',
      favicon: 'assets/icons/sources/wallhaven.png',
    },
    {
      id: 'wallpapers-com',
      name: 'Wallpapers.com',
      url: 'https://wallpapers.com/',
      description:
        'A broad wallpaper catalogue organised by device and theme, mixing free collections with premium options for desktop and mobile screens.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Architecture', 'Space', 'Anime', 'Landscape', 'Dark Wallpapers', 'Seasonal'],
      pricing: 'Free + paid',
      pricingGroup: 'mixed',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/wallpapers.svg',
      favicon: 'assets/icons/sources/wallpapers.png',
    },
    {
      id: 'behance',
      name: 'Behance',
      url: 'https://www.behance.net/',
      description:
        'Creative portfolios spanning photography, illustration, 3D and architecture. Browse for a visual direction, then contact the creator about licensing before using their work.',
      categories: ['Minimal', 'Abstract', 'Architecture', 'Photography', 'Landscape'],
      pricing: 'Free to browse · licensing varies',
      pricingGroup: 'varies',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/behance.svg',
      favicon: 'assets/icons/sources/behance.png',
    },
    {
      id: 'artstation',
      name: 'ArtStation',
      url: 'https://www.artstation.com/',
      description:
        'Portfolios from concept artists, illustrators and 3D environment designers. A good place to discover sci-fi, fantasy and stylised worlds.',
      categories: ['Abstract', 'Architecture', 'Space', 'Anime'],
      pricing: 'Free to browse · licensing varies',
      pricingGroup: 'varies',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/artstation.svg',
      favicon: 'assets/icons/sources/artstation.png',
    },
    {
      id: 'flickr',
      name: 'Flickr',
      url: 'https://www.flickr.com/',
      description:
        'A long-running photo-sharing community with millions of public photos. Use Flickr’s license filters to find images you are allowed to reuse, and check each photo’s terms.',
      categories: ['Nature', 'Photography', 'Landscape', 'Architecture', 'Abstract'],
      pricing: 'Free + paid memberships · licenses vary',
      pricingGroup: 'mixed',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/flickr.svg',
      favicon: 'assets/icons/sources/flickr.png',
    },
    {
      id: 'nasa',
      name: 'NASA Image and Video Library',
      url: 'https://images.nasa.gov/',
      description:
        'Official NASA image, video and audio library covering missions, Earth observation and deep space. NASA media is generally not copyrighted; review NASA’s media usage guidelines before publishing.',
      categories: ['Space', 'Photography', 'Abstract'],
      pricing: 'Free · NASA usage guidelines',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: true,
      thumbnail: 'assets/images/sources/nasa.svg',
      favicon: 'assets/icons/sources/nasa.png',
    },
    {
      id: 'esa',
      name: 'ESA Multimedia',
      url: 'https://www.esa.int/ESA_Multimedia/Images',
      description:
        'Official image, video and animation gallery from the European Space Agency, featuring missions, Earth observation and space science. Check ESA’s usage guidelines before reuse.',
      categories: ['Space', 'Photography'],
      pricing: 'Free · ESA usage guidelines',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/esa.svg',
      favicon: 'assets/icons/sources/esa.png',
    },
    {
      id: 'deviantart',
      name: 'DeviantArt',
      url: 'https://www.deviantart.com/',
      description:
        'A large community for digital art, wallpapers, fan art and illustration. Some artists offer free downloads while others sell prints or subscriptions — always check the individual artist’s rules.',
      categories: ['Minimal', 'Abstract', 'Space', 'Anime', 'Dark Wallpapers', 'Seasonal'],
      pricing: 'Free + paid',
      pricingGroup: 'mixed',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/deviantart.svg',
      favicon: 'assets/icons/sources/deviantart.png',
    },
    {
      id: 'alphacoders',
      name: 'Alpha Coders',
      url: 'https://alphacoders.com/',
      description:
        'A wallpaper and fan-art gallery covering anime, games, movies, nature and abstract themes, with resolution, rating and popularity filters.',
      categories: ['Nature', 'Minimal', 'Abstract', 'Architecture', 'Space', 'Anime', 'Landscape', 'Dark Wallpapers', 'Seasonal'],
      pricing: 'Free',
      pricingGroup: 'free',
      platforms: ['Desktop', 'Mobile'],
      featured: false,
      thumbnail: 'assets/images/sources/alphacoders.svg',
      favicon: 'assets/icons/sources/alphacoders.png',
    },
    {
      id: 'bing-wallpaper',
      name: 'Bing Wallpaper',
      url: 'https://www.microsoft.com/en-us/bing/bing-wallpaper',
      description:
        'Daily photo wallpapers curated by Bing. Browse recent scenes and download desktop backgrounds from Microsoft’s official Bing Wallpaper page.',
      categories: ['Nature', 'Photography', 'Landscape', 'Architecture', 'Seasonal', 'Minimal'],
      pricing: 'Free',
      pricingGroup: 'free',
      platforms: ['Desktop'],
      featured: false,
      thumbnail: 'assets/images/sources/bing.svg',
      favicon: 'assets/icons/sources/bing.png',
    },
  ];

  const previews = [
    {
      id: 'first-light',
      title: 'First Light',
      category: 'Nature',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/first-light-640.webp',
      full: 'assets/wallpapers/first-light-1280.webp',
      high: 'assets/wallpapers/high/first-light.webp',
      alt: 'First Light — bundled Nook starter wallpaper with soft mountain tones',
      tall: true,
    },
    {
      id: 'minimal-arches',
      title: 'Quiet Arches',
      category: 'Minimal',
      sourceName: 'Nook showcase artwork',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/site/assets/wallpapers',
      thumb: 'assets/wallpapers/minimal-arches.svg',
      full: 'assets/wallpapers/minimal-arches.svg',
      high: 'assets/wallpapers/minimal-arches.svg',
      alt: 'Warm minimalist arch composition in cream and amber',
      tall: false,
    },
    {
      id: 'sea-of-clouds',
      title: 'Sea of Clouds',
      category: 'Landscape',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/sea-of-clouds-640.webp',
      full: 'assets/wallpapers/sea-of-clouds-1280.webp',
      high: 'assets/wallpapers/high/sea-of-clouds.webp',
      alt: 'Sea of Clouds — bundled Nook landscape wallpaper',
      tall: false,
    },
    {
      id: 'space-phases',
      title: 'Orbital Light',
      category: 'Space',
      sourceName: 'Nook showcase artwork',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/site/assets/wallpapers',
      thumb: 'assets/wallpapers/space-phases.svg',
      full: 'assets/wallpapers/space-phases.svg',
      high: 'assets/wallpapers/space-phases.svg',
      alt: 'Stylised planet with an amber orbit in a deep blue starfield',
      tall: true,
    },
    {
      id: 'aurora-ridge',
      title: 'Aurora Ridge',
      category: 'Mountains',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/aurora-ridge-640.webp',
      full: 'assets/wallpapers/aurora-ridge-1280.webp',
      high: 'assets/wallpapers/high/aurora-ridge.webp',
      alt: 'Aurora Ridge — bundled Nook mountain wallpaper',
      tall: false,
    },
    {
      id: 'architecture-lines',
      title: 'Sunlit Geometry',
      category: 'Architecture',
      sourceName: 'Nook showcase artwork',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/site/assets/wallpapers',
      thumb: 'assets/wallpapers/architecture-lines.svg',
      full: 'assets/wallpapers/architecture-lines.svg',
      high: 'assets/wallpapers/architecture-lines.svg',
      alt: 'Geometric architectural lines with warm light and cool shadow',
      tall: false,
    },
    {
      id: 'cathedral-pines',
      title: 'Cathedral Pines',
      category: 'Nature',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/cathedral-pines-640.webp',
      full: 'assets/wallpapers/cathedral-pines-1280.webp',
      high: 'assets/wallpapers/high/cathedral-pines.webp',
      alt: 'Cathedral Pines — bundled Nook forest wallpaper',
      tall: false,
    },
    {
      id: 'abstract-tides',
      title: 'Tidal Motion',
      category: 'Abstract',
      sourceName: 'Nook showcase artwork',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/site/assets/wallpapers',
      thumb: 'assets/wallpapers/abstract-tides.svg',
      full: 'assets/wallpapers/abstract-tides.svg',
      high: 'assets/wallpapers/abstract-tides.svg',
      alt: 'Abstract teal and amber flowing waves on a dark background',
      tall: true,
    },
    {
      id: 'quiet-woods',
      title: 'Quiet Woods',
      category: 'Nature',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/quiet-woods-640.webp',
      full: 'assets/wallpapers/quiet-woods-1280.webp',
      high: 'assets/wallpapers/high/quiet-woods.webp',
      alt: 'Quiet Woods — bundled Nook woodland wallpaper',
      tall: true,
    },
    {
      id: 'seasonal-ember',
      title: 'Ember Season',
      category: 'Seasonal',
      sourceName: 'Nook showcase artwork',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/site/assets/wallpapers',
      thumb: 'assets/wallpapers/seasonal-ember.svg',
      full: 'assets/wallpapers/seasonal-ember.svg',
      high: 'assets/wallpapers/seasonal-ember.svg',
      alt: 'Layered autumn hills in ember orange, plum and warm gold',
      tall: false,
    },
    {
      id: 'high-pass',
      title: 'High Pass',
      category: 'Landscape',
      sourceName: 'Nook starter library',
      sourceUrl: 'https://github.com/parenthesis-in/nook/tree/master/public/wallpapers',
      thumb: 'assets/wallpapers/high-pass-640.webp',
      full: 'assets/wallpapers/high-pass-1280.webp',
      high: 'assets/wallpapers/high/high-pass.webp',
      alt: 'High Pass — bundled Nook mountain pass wallpaper',
      tall: false,
    },
  ];

  window.NOOK_WALLPAPERS = { categories, sources, previews };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'className') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children) {
      if (child == null) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function makeFavicon(source) {
    const wrap = el('span', { className: 'source-favicon', 'aria-hidden': 'true' });
    if (source.favicon) {
      const img = el('img', { src: assetUrl(source.favicon), alt: '', width: 20, height: 20, loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', () => {
        img.remove();
        wrap.textContent = source.name.charAt(0);
      });
      wrap.append(img);
    } else {
      wrap.textContent = source.name.charAt(0);
    }
    return wrap;
  }

  function pricingClass(group) {
    return group === 'free' ? 'chip-free' : 'chip-paid';
  }

  function initDirectory() {
    const section = document.querySelector('[data-wallpaper-directory]');
    if (!section) return;

    const state = { query: '', category: 'All', pricing: 'all', sort: 'az' };
    const searchInput = section.querySelector('[data-source-search]');
    const pricingSelect = section.querySelector('[data-source-pricing]');
    const sortSelect = section.querySelector('[data-source-sort]');
    const chipsWrap = section.querySelector('[data-source-categories]');
    const grid = section.querySelector('[data-source-grid]');
    const countEl = section.querySelector('[data-source-count]');
    const clearBtn = section.querySelector('[data-clear-filters]');

    const counts = {};
    for (const c of categories) counts[c] = c === 'All' ? sources.length : sources.filter((s) => s.categories.includes(c)).length;

    const chipButtons = categories.map((category) => {
      const btn = el('button', {
        type: 'button',
        className: 'chip-btn',
        'aria-pressed': String(category === 'All'),
        dataset: { category },
      }, [
        category,
        el('span', { className: 'count', text: String(counts[category]) }),
      ]);
      btn.addEventListener('click', () => {
        state.category = category;
        updateChips();
        render();
      });
      return btn;
    });
    chipsWrap.replaceChildren(...chipButtons);

    function updateChips() {
      for (const btn of chipButtons) btn.setAttribute('aria-pressed', String(btn.dataset.category === state.category));
    }

    function currentList() {
      const q = state.query.trim().toLowerCase();
      const filtered = sources.filter((source) => {
        if (q && !source.name.toLowerCase().includes(q)) return false;
        if (state.category !== 'All' && !source.categories.includes(state.category)) return false;
        if (state.pricing !== 'all' && source.pricingGroup !== state.pricing) return false;
        return true;
      });
      return filtered.sort((a, b) => (state.sort === 'za' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));
    }

    function renderCard(source) {
      const thumb = el('div', { className: 'source-thumb' }, [
        el('img', {
          src: assetUrl(source.thumbnail),
          alt: '',
          width: 800,
          height: 450,
          loading: 'lazy',
          decoding: 'async',
        }),
      ]);
      if (source.featured) thumb.append(el('span', { className: 'featured-badge', text: 'Featured' }));

      const facts = el('div', { className: 'source-facts' }, [
        el('span', { className: `chip ${pricingClass(source.pricingGroup)}`, text: source.pricing }),
        ...source.platforms.map((platform) => el('span', { className: 'chip', text: platform })),
      ]);

      const card = el('a', {
        className: 'source-card card',
        href: source.url,
        target: '_blank',
        rel: 'noopener noreferrer',
        'aria-label': `Visit ${source.name} (opens in a new tab)`,
      }, [
        thumb,
        el('div', { className: 'source-body' }, [
          el('div', { className: 'source-head' }, [makeFavicon(source), el('h3', { text: source.name })]),
          el('p', { text: source.description }),
          el('div', { className: 'source-tags' }, source.categories.map((cat) => el('span', { className: 'chip', text: cat }))),
          facts,
          el('div', { className: 'source-foot' }, [el('span', { text: 'Visit website' }), el('span', { 'aria-hidden': 'true', text: '↗' })]),
        ]),
      ]);
      return card;
    }

    function render() {
      const list = currentList();
      countEl.textContent = `${list.length} of ${sources.length} sources`;
      if (!list.length) {
        grid.replaceChildren(
          el('div', { className: 'empty-state card' }, [
            el('h3', { text: 'No wallpaper sources match those filters.' }),
            el('p', { text: 'Try a different category or clear the filters to see the full directory.' }),
          ]),
        );
        return;
      }
      grid.replaceChildren(...list.map(renderCard));
    }

    searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      render();
    });
    pricingSelect.addEventListener('change', () => {
      state.pricing = pricingSelect.value;
      render();
    });
    sortSelect.addEventListener('change', () => {
      state.sort = sortSelect.value;
      render();
    });
    clearBtn.addEventListener('click', () => {
      state.query = '';
      state.category = 'All';
      state.pricing = 'all';
      state.sort = 'az';
      searchInput.value = '';
      pricingSelect.value = 'all';
      sortSelect.value = 'az';
      updateChips();
      render();
      searchInput.focus();
    });

    render();
  }

  function initGallery() {
    const gallery = document.querySelector('[data-wallpaper-gallery]');
    if (!gallery) return;

    const lightbox = document.querySelector('[data-lightbox]');
    const imgEl = lightbox.querySelector('[data-lightbox-img]');
    const titleEl = lightbox.querySelector('[data-lightbox-title]');
    const metaEl = lightbox.querySelector('[data-lightbox-meta]');
    const sourceLink = lightbox.querySelector('[data-lightbox-source]');
    const copyBtn = lightbox.querySelector('[data-lightbox-copy]');
    const closeBtn = lightbox.querySelector('[data-lightbox-close]');
    const prevBtn = lightbox.querySelector('[data-lightbox-prev]');
    const nextBtn = lightbox.querySelector('[data-lightbox-next]');

    let activeIndex = 0;
    let opener = null;
    const cards = [];

    const show = (index) => {
      activeIndex = (index + previews.length) % previews.length;
      const item = previews[activeIndex];
      imgEl.src = assetUrl(item.full);
      imgEl.alt = item.alt;
      titleEl.textContent = item.title;
      metaEl.textContent = `${item.category} · ${item.sourceName}`;
      sourceLink.href = item.sourceUrl;
      sourceLink.setAttribute('aria-label', `View original source for ${item.title} (opens in a new tab)`);
      if (copyBtn) {
        copyBtn.dataset.copyUrl = assetUrl(item.high);
        copyBtn.classList.remove('is-copied');
        const label = copyBtn.querySelector('.copy-label');
        if (label) label.textContent = 'Copy high-res URL';
      }
    };

    const open = (index, trigger) => {
      opener = trigger || null;
      show(index);
      if (typeof lightbox.showModal === 'function') lightbox.showModal();
      else lightbox.setAttribute('open', '');
      document.documentElement.style.overflow = 'hidden';
    };

    const close = () => {
      if (typeof lightbox.close === 'function') lightbox.close();
      else lightbox.removeAttribute('open');
      document.documentElement.style.overflow = '';
      if (opener && typeof opener.focus === 'function') opener.focus();
    };

    previews.forEach((item, index) => {
      const srcset = item.thumb === item.full ? undefined : `${assetUrl(item.thumb)} 640w, ${assetUrl(item.full)} 1280w`;
      const img = el('img', {
        src: assetUrl(item.thumb),
        srcset,
        sizes: '(min-width: 1060px) 370px, (min-width: 640px) 50vw, 92vw',
        alt: item.alt,
        width: 640,
        height: 400,
        loading: 'lazy',
        decoding: 'async',
      });
      const openBtn = el('button', {
        type: 'button',
        className: 'gallery-open',
        'aria-label': `Open larger preview of ${item.title}`,
      }, [img]);
      const copyBtnCard = el('button', {
        type: 'button',
        className: 'copy-btn',
        'data-copy-url': assetUrl(item.high),
        'aria-label': `Copy highest-quality image URL for ${item.title}`,
        title: 'Copy highest-quality image URL',
      }, [
        el('span', { className: 'copy-label', text: 'Copy URL' }),
      ]);
      const card = el('article', {
        className: `gallery-card${item.tall ? ' tall' : ''}`,
      }, [
        openBtn,
        el('div', { className: 'gallery-card-caption' }, [
          el('div', {}, [el('strong', { text: item.title }), el('span', { text: item.sourceName })]),
          el('div', { className: 'gallery-card-actions' }, [
            el('span', { className: 'chip', text: item.category }),
            copyBtnCard,
          ]),
        ]),
      ]);
      openBtn.addEventListener('click', () => open(index, openBtn));
      cards.push(card);
    });
    gallery.replaceChildren(...cards);

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', () => show(activeIndex - 1));
    nextBtn.addEventListener('click', () => show(activeIndex + 1));
    lightbox.addEventListener('click', (event) => {
      if (event.target === lightbox) close();
    });
    lightbox.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        show(activeIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        show(activeIndex + 1);
      }
    });
    lightbox.addEventListener('close', () => {
      document.documentElement.style.overflow = '';
      if (opener && typeof opener.focus === 'function') opener.focus();
    });
  }

  function init() {
    initDirectory();
    initGallery();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
