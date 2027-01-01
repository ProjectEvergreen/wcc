/*
 * Use Case
 * Run wcc against nested custom elements with declarative shadow dom from an HTML string.
 *
 * User Result
 * Should return the expected HTML output for all levels of element nesting.
 *
 * User Workspace
 * src/
 *   components/
 *     navigation.js
 *     header.js
 */
import { expect } from 'chai';
import { JSDOM } from 'jsdom';
import { renderFromHTML } from 'wc-compiler';

describe('Run WCC ', function () {
  const LABEL = 'Using renderFromHTML';
  const TITLE = 'Welcome to my site';
  let rawHtml;
  let dom;
  let assetMetadata;

  before(async function () {
    const { html, metadata } = await renderFromHTML(
      `
      <html>
        <head>
          <title>WCC</title>
        </head>
        <body>
          <wcc-html-header title="${TITLE}"></wcc-html-header>
          <h1>Home Page</h1>
        </body>
      </html>
    `,
      [new URL('./src/components/header.js', import.meta.url)],
    );

    rawHtml = html;
    dom = new JSDOM(html);
    assetMetadata = metadata;
  });

  describe(LABEL, function () {
    describe('document roots', function () {
      it('preserves a standalone <head> without adding <html> or <body>', async function () {
        const markup = '<head><title>My page</title></head>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('closes a standalone <head> with an omitted end tag without adding a <body>', async function () {
        const { html } = await renderFromHTML('<head><title>My page</title>');

        expect(html).to.equal('<head><title>My page</title></head>');
      });

      it('keeps an empty <body> when the preceding </head> is omitted', async function () {
        const { html } = await renderFromHTML('<head><title>My page</title><body></body>');

        expect(html).to.equal('<head><title>My page</title></head><body></body>');
      });

      it('preserves attributes on a standalone <head>', async function () {
        const markup = '<head id="meta"><title>My page</title></head>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('preserves a standalone <body> without adding <html> or <head>', async function () {
        const markup = '<body><p>Hello</p></body>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('preserves attributes on a standalone <body>', async function () {
        const markup = '<body class="page"><p>Hello</p></body>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('keeps explicitly empty <head> and <body> siblings', async function () {
        const markup = '<head></head><body></body>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('preserves <head> content in an explicit HTML document', async function () {
        const markup = '<html><head><title>My page</title></head><body><p>Hello</p></body></html>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('preserves comments around a standalone <head>', async function () {
        const markup = '<!-- header --><head></head><!-- <body> -->';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('ignores document tags in script text', async function () {
        const markup = '<script>const example = "<html>";</script>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('ignores document tags in attributes and head scripts', async function () {
        const markup =
          '<head><meta content="<body>"><script>const example = "<html>";</script></head>';
        const { html } = await renderFromHTML(markup);

        expect(html).to.equal(markup);
      });

      it('normalizes omitted tags in a full HTML document', async function () {
        const { html } = await renderFromHTML(
          '<html><title>My page</title><main>Hello</main></html>',
        );

        expect(html).to.equal(
          '<html><head><title>My page</title></head><body><main>Hello</main></body></html>',
        );
      });

      it('retains table normalization inside a standalone <body>', async function () {
        const { html } = await renderFromHTML(
          '<body><table><tr><td>Hello</td></tr></table></body>',
        );

        expect(html).to.equal('<body><table><tbody><tr><td>Hello</td></tr></tbody></table></body>');
      });
    });

    describe('static page content', function () {
      it('should have the expected <html> tag the page', function () {
        expect(rawHtml.indexOf('<html>') >= 0).to.equal(true);
      });

      it('should have the expected <title> tag the page', function () {
        expect(dom.window.document.querySelectorAll('html').length).to.equal(1);
        expect(dom.window.document.querySelector('title').textContent).to.equal('WCC');
      });

      it('should have the expected <head> tag the page', function () {
        expect(rawHtml.indexOf('<head>') >= 0).to.equal(true);
      });

      it('should have the expected <body> tag the page', function () {
        expect(rawHtml.indexOf('<body>') >= 0).to.equal(true);
      });

      it('should have the expected static content for the page', function () {
        expect(dom.window.document.querySelector('h1').textContent).to.equal('Home Page');
      });
    });

    describe('custom header element with nested navigation element', function () {
      let headerContentsDom;

      before(function () {
        headerContentsDom = new JSDOM(
          dom.window.document.querySelectorAll('wcc-html-header template[shadowrootmode="open"]')[0]
            .innerHTML,
        );
      });

      it('should have a <header> tag within the <template> shadowroot', function () {
        expect(headerContentsDom.window.document.querySelectorAll('header').length).to.equal(1);
      });

      it('should have expected content within the <header> tag', function () {
        const content = headerContentsDom.window.document.querySelector('header a h4').textContent;

        expect(content).to.contain(TITLE);
      });

      describe('nested navigation element', function () {
        let navigationContentsDom;

        before(function () {
          navigationContentsDom = new JSDOM(
            headerContentsDom.window.document.querySelectorAll(
              'wcc-navigation template[shadowrootmode="open"]',
            )[0].innerHTML,
          );
        });

        it('should have a <nav> tag within the <template> shadowroot', function () {
          expect(navigationContentsDom.window.document.querySelectorAll('nav').length).to.equal(1);
        });

        it('should have three links within the <nav> element', function () {
          const links = navigationContentsDom.window.document.querySelectorAll('nav ul li a');

          expect(links.length).to.equal(3);
        });
      });
    });

    describe(LABEL, function () {
      it('should have two custom elements in the asset graph', function () {
        expect(Object.keys(assetMetadata).length).to.equal(2);
      });

      it('should have the correct attributes for each asset', function () {
        Object.entries(assetMetadata).forEach((asset) => {
          const isEntry = asset[0] === 'wcc-html-header';

          expect(asset[0]).to.not.be.undefined;
          expect(asset[1].instanceName).to.not.be.undefined;
          expect(asset[1].moduleURL).to.not.be.undefined;
          expect(asset[1].isEntry).to.equal(isEntry);
        });
      });
    });
  });
});
