/* Nook public resource hub — third-party links kept separate from official Nook links. */
(() => {
  'use strict';

  const root = document.documentElement.dataset.root || './';
  const assetUrl = (path) => `${root}${path}`;

  const groups = [
    {
      category: 'Wallpapers',
      intro: 'Places to discover high-resolution photography and desktop or mobile backgrounds.',
      items: [
        {
          name: 'Unsplash',
          url: 'https://unsplash.com/',
          icon: 'assets/icons/resources/unsplash.png',
          description: 'Beautiful, high-resolution photography for desktops, laptops and mobile screens.',
          tag: 'Photography · Nature · Minimal',
        },
        {
          name: 'Pexels',
          url: 'https://www.pexels.com/',
          icon: 'assets/icons/resources/pexels.png',
          description: 'Free stock photos and videos from a global community of photographers.',
          tag: 'Free photos · Video',
        },
        {
          name: 'Wallhaven',
          url: 'https://wallhaven.cc/',
          icon: 'assets/icons/resources/wallhaven.png',
          description: 'Community wallpaper library with rich resolution, colour and tag filters.',
          tag: 'Wallpapers · Desktop · Mobile',
        },
        {
          name: 'NASA Images',
          url: 'https://images.nasa.gov/',
          icon: 'assets/icons/resources/nasa.png',
          description: 'Official NASA image and video library — space, Earth science and mission photography.',
          tag: 'Space · Public domain media',
        },
      ],
    },
    {
      category: 'Productivity',
      intro: 'Independent tools that pair well with Nook if you want extra planning or focus features.',
      items: [
        {
          name: 'Pomofocus',
          url: 'https://pomofocus.io/',
          icon: 'assets/icons/resources/pomofocus.png',
          description: 'A clean browser Pomodoro timer with customisable focus and break lengths.',
          tag: 'Timer · Focus',
        },
        {
          name: 'Todoist',
          url: 'https://todoist.com/',
          icon: 'assets/icons/resources/todoist.png',
          description: 'A task manager for personal to-do lists, projects and recurring reminders.',
          tag: 'Tasks · Planning',
        },
        {
          name: 'Notion',
          url: 'https://www.notion.so/',
          icon: 'assets/icons/resources/notion.png',
          description: 'A flexible workspace for notes, documents, wikis and lightweight databases.',
          tag: 'Notes · Workspace',
        },
      ],
    },
    {
      category: 'Design Inspiration',
      intro: 'Portfolios and galleries for discovering visual directions, interfaces and creative work.',
      items: [
        {
          name: 'Dribbble',
          url: 'https://dribbble.com/',
          icon: 'assets/icons/resources/dribbble.png',
          description: 'Design inspiration and portfolios from UI, brand and product designers around the world.',
          tag: 'UI · Illustration · Branding',
        },
        {
          name: 'Behance',
          url: 'https://www.behance.net/',
          icon: 'assets/icons/resources/behance.png',
          description: 'Creative portfolios spanning illustration, photography, typography and architecture.',
          tag: 'Portfolios · Creative work',
        },
        {
          name: 'Awwwards',
          url: 'https://www.awwwards.com/',
          icon: 'assets/icons/resources/awwwards.png',
          description: 'Web design inspiration, case studies and award-winning websites.',
          tag: 'Web design · Inspiration',
        },
      ],
    },
    {
      category: 'Developer Resources',
      intro: 'Documentation and references for building, extending or learning about the web.',
      items: [
        {
          name: 'GitHub',
          url: 'https://github.com/',
          icon: 'assets/icons/resources/github.png',
          description: 'Code hosting and collaboration. Nook’s own source code and releases live on GitHub.',
          tag: 'Code · Open source',
        },
        {
          name: 'MDN Web Docs',
          url: 'https://developer.mozilla.org/',
          icon: 'assets/icons/resources/mdn.png',
          description: 'Reference documentation for HTML, CSS, JavaScript and browser APIs.',
          tag: 'Documentation · Web platform',
        },
        {
          name: 'CSS-Tricks',
          url: 'https://css-tricks.com/',
          icon: 'assets/icons/resources/css-tricks.png',
          description: 'Articles, guides and examples covering CSS, layout and front-end craft.',
          tag: 'CSS · Front-end',
        },
      ],
    },
  ];

  window.NOOK_RESOURCES = groups;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'className') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children) {
      if (child == null) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function favicon(item) {
    const wrap = el('span', { className: 'resource-icon', 'aria-hidden': 'true' });
    if (item.icon) {
      const img = el('img', { src: assetUrl(item.icon), alt: '', width: 22, height: 22, loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', () => {
        img.remove();
        wrap.textContent = item.name.charAt(0);
      });
      wrap.append(img);
    } else {
      wrap.textContent = item.name.charAt(0);
    }
    return wrap;
  }

  function renderResources() {
    const container = document.querySelector('[data-resources-grid]');
    if (!container) return;

    const sections = groups.map((group) => {
      const headingId = `resources-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const grid = el(
        'div',
        { className: 'resource-grid' },
        group.items.map((item) =>
          el(
            'a',
            {
              className: 'resource-card card',
              href: item.url,
              target: '_blank',
              rel: 'noopener noreferrer',
              'aria-label': `Visit ${item.name} (opens in a new tab)`,
            },
            [
              el('div', { className: 'resource-card-head' }, [favicon(item), el('h3', { text: item.name })]),
              el('p', { text: item.description }),
              el('span', { className: 'chip', text: item.tag }),
              el('span', { className: 'resource-link' }, [
                el('span', { text: `Visit ${item.name}` }),
                el('span', { 'aria-hidden': 'true', text: '↗' }),
              ]),
            ],
          ),
        ),
      );
      return el('section', { className: 'resource-category', 'aria-labelledby': headingId }, [
        el('div', { className: 'resource-category-head' }, [el('h2', { id: headingId, text: group.category })]),
        el('p', { className: 'muted small', text: group.intro }),
        grid,
      ]);
    });

    container.replaceChildren(...sections);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderResources);
  else renderResources();
})();
