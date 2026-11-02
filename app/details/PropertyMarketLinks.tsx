import { ExternalLink, Home, Tag } from "lucide-react";

type PropertyMarketLinksProps = {
  address: string;
};

function pathToken(value: string) {
  return encodeURIComponent(value.trim())
    .replace(/%20/g, "-")
    .replace(/%2C/g, "")
    .replace(/%2F/g, "-");
}

export default function PropertyMarketLinks({ address }: PropertyMarketLinksProps) {
  const hasAddress = Boolean(address.trim());
  const zillowSlug = pathToken(address);
  const zillowUrl = `https://www.zillow.com/homes/${zillowSlug}_rb/`;

  return (
    <section className="property-market" aria-labelledby="property-market-title">
      <div className="property-market-heading">
        <div className="property-market-icon" aria-hidden="true">
          <Tag size={18} />
        </div>
        <div>
          <p className="eyebrow">Market check</p>
          <h2 id="property-market-title">See the current property price</h2>
        </div>
      </div>
      <p className="property-market-copy">
        Public building records do not include live listing prices. Search this address on Zillow to see the current asking price, history, and listing details.
      </p>
      <div className="property-market-links">
        <a
          className="property-market-link property-market-link-primary"
          href={hasAddress ? zillowUrl : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!hasAddress}
          tabIndex={hasAddress ? undefined : -1}
        >
          <Home size={17} aria-hidden="true" />
          Check price on Zillow
          <ExternalLink size={15} aria-hidden="true" />
        </a>
      </div>
      <p className="property-market-note">Opens Zillow in a new tab. Availability and prices are provided by Zillow.</p>
    </section>
  );
}
