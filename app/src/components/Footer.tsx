interface FooterProps {
  onOpenAdmin: () => void;
}

export function Footer({ onOpenAdmin }: FooterProps) {
  return (
    <footer className="site-footer">
      <img className="drawing drawing--duck site-footer__duck" src="/drawings/oAFOu01.svg" alt="" />
      Teddy (Sheddy Resident), Webmaster &middot; Hosted by Geocities
      <span className="site-footer__sep">•</span>
      <a
        href="/admin"
        onClick={(event) => {
          event.preventDefault();
          onOpenAdmin();
        }}
      >
        Admin
      </a>
    </footer>
  );
}
