import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

const demoPolicies = {
  '/terms': {
    title: 'Terms of Service',
    intro: 'This site is currently a portfolio demonstration. It does not accept real alcohol orders or provide delivery.',
    sections: [
      ['Demo use', 'You may browse the catalog and try the interface. Checkout and payment flows are demonstrations and must not be used for real purchases.'],
      ['Age and responsible use', 'Alcohol is restricted to adults. The site age check is a demo and does not replace legally required identity, age, or delivery checks.'],
    ],
  },
  '/privacy': {
    title: 'Privacy Notice',
    intro: 'This deployed site is a portfolio demonstration. Please do not enter real identity, payment, or other sensitive personal information.',
    sections: [
      ['Information used by the demo', 'Account, address, location, and order details entered into the demo may be sent to its backend to demonstrate app features.'],
      ['Payment and identity', 'Payment uses test mode. Identity verification in this demo is not a production verification service.'],
    ],
  },
  '/refund-policy': {
    title: 'Refund Information',
    intro: 'This portfolio demonstration does not accept real orders, take live payments, or deliver products.',
    sections: [
      ['Test transactions', 'Any payment screen is for testing only. Do not enter real card or bank details. Test transactions do not represent a purchase or a refundable live charge.'],
      ['Live service', 'A live ordering and refund policy has not been published for this demo.'],
    ],
  },
};

export default function Policies() {
  const { pathname } = useLocation();
  const policy = demoPolicies[pathname];

  return (
    <main className="mx-auto min-h-[60vh] max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to home
      </Link>
      <div className="rounded-2xl border border-dark-100 bg-white p-6 shadow-card sm:p-9">
        <div className="mb-5 flex items-center gap-3">
          <ShieldCheck className="h-7 w-7 text-primary" aria-hidden="true" />
          <h1 className="text-2xl font-display font-bold text-dark-900 sm:text-3xl">{policy.title}</h1>
        </div>
        <p className="mb-7 leading-relaxed text-dark-600">{policy.intro}</p>
        <div className="space-y-6">
          {policy.sections.map(([heading, text]) => (
            <section key={heading}>
              <h2 className="mb-2 text-lg font-semibold text-dark-900">{heading}</h2>
              <p className="leading-relaxed text-dark-600">{text}</p>
            </section>
          ))}
        </div>
        <p className="mt-8 border-t border-dark-100 pt-5 text-sm text-dark-500">
          These demo notices are not the terms, privacy notice, or refund policy for a live retailer.
        </p>
      </div>
    </main>
  );
}
