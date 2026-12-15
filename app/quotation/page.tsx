'use client';

import { useEffect, useState } from 'react';
import { QUOTE_FROM, QUOTE_UNTIL, fmtDate, isQuoteLive } from '../components/redesign/quotation';
import './quotation.css';

export default function QuotationPage() {
  const [state, setState] = useState<'loading' | 'live' | 'early' | 'expired'>('loading');
  useEffect(() => {
    const now = Date.now();
    setState(isQuoteLive(now) ? 'live' : now < QUOTE_FROM.getTime() ? 'early' : 'expired');
  }, []);

  const from = fmtDate(QUOTE_FROM);
  const until = fmtDate(QUOTE_UNTIL);

  if (state === 'loading') return <main className="q-body" />;
  if (state !== 'live') {
    return (
      <main className="q-body">
        <div className="q-page q-expired">
          <div className="q-bar" />
          <img src="/cmm-logo.png" alt="Click Mine Media logo" className="q-logo" />
          <h1>{state === 'expired' ? 'This quotation has expired' : 'This quotation is not open yet'}</h1>
          <p>It was valid from {from} to {until}.</p>
          <p>For a fresh quotation, call <a href="tel:+919209774877">+91 92097 74877</a> or visit <a href="/">clickminemedia.com</a>.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="q-body">
      <div className="q-page">
        <div className="q-bar" />
        <header className="q-head">
          <img src="/cmm-logo.png" alt="Click Mine Media logo" className="q-logo" />
          <div>
            <h1>QUOTATION</h1>
            <p><b>Valid from:</b> {from}</p>
            <p><b>Valid until:</b> {until}</p>
          </div>
        </header>

        <div className="q-validity">
          <span className="q-label">VALID FOR 1 WEEK ONLY</span>
          <strong>This quotation is valid from {from} to {until}</strong>
          <span>After {until} this quotation will no longer apply.</span>
        </div>

        <h2>We Will Build For You</h2>
        <div className="q-cards">
          <div className="q-card"><b>Website</b>Design and development</div>
          <div className="q-card"><b>Android App</b>For Android phones</div>
          <div className="q-card"><b>iOS App</b>For iPhone</div>
        </div>

        <h2>FREE for 3 Months: Social Media Handling and Marketing</h2>
        <p style={{ marginBottom: 6 }}>Instagram • Facebook • YouTube | 5 posts per week (about 20 per month)</p>
        <table>
          <tbody>
            <tr><th>Content</th><th className="n">Per Month</th><th className="n">3 Months</th></tr>
            <tr><td>Image posts / carousels</td><td className="n">8</td><td className="n">24</td></tr>
            <tr><td>AI videos</td><td className="n">6</td><td className="n">18</td></tr>
            <tr><td>Reels edited from your videos</td><td className="n">6</td><td className="n">18</td></tr>
            <tr><th>Total posts</th><th className="n">20</th><th className="n">60</th></tr>
          </tbody>
        </table>
        <p style={{ marginTop: 6 }}>Also included: captions, publishing and festival creatives (within the total posts).</p>

        <h2>FREE for 3 Months: SEO and AI Search</h2>
        <ul>
          <li>Keywords for Google and AI search (SEO, GEO, AEO, AIO)</li>
          <li>Blogs with images, FAQs and backlinks</li>
          <li>Up to 3 website changes per month</li>
        </ul>

        <div className="q-price">
          Total Project Price
          <strong>₹1,25,000</strong>
          Website + Android App + iOS App. Final price depends on features.<br />
          Social media handling (worth ₹75,000) and SEO are FREE for 3 months.
        </div>

        <h2>Terms</h2>
        <ul className="q-terms">
          <li>This quotation is valid for 1 week only: {from} to {until}.</li>
          <li>Free services are valid for 3 months only. Regular charges apply after that.</li>
          <li>Up to 4 creative revisions and 3 website changes per month.</li>
          <li>Extra revisions, major changes or additional work are charged separately.</li>
          <li>Content follows a monthly plan agreed by both sides.</li>
        </ul>

        <footer className="q-foot">
          <div><b>Niraj</b><br />ClickMineMedia<br /><a href="https://www.clickminemedia.com">www.clickminemedia.com</a></div>
          <div className="q-print-only">Client Signature: ____________________</div>
        </footer>

        <button className="q-print" onClick={() => window.print()}>Download / Print PDF</button>
      </div>
    </main>
  );
}
