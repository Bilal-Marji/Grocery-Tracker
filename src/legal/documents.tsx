import type { ReactNode } from 'react'

// The Privacy Policy and Terms of Use, in plain language. Written for this app and for Ontario and
// Canada, using General Legal's free (CC0) attorney-drafted templates as the checklist of what to
// cover; their US-only parts (California privacy law, US arbitration) are left out. Every claim
// here must stay true of the app: update the text in the same change as any behaviour it describes.

export const CONTACT_EMAIL = 'mail.grocerytracker@gmail.com'
export const LAST_UPDATED = 'December 15, 2026'

export interface LegalSection {
  heading: string
  body: ReactNode
}

export interface LegalDoc {
  title: string
  intro: ReactNode
  sections: LegalSection[]
}

const Mail = () => (
  <a href={`mailto:${CONTACT_EMAIL}`} className="text-tint underline underline-offset-2" data-selectable>
    {CONTACT_EMAIL}
  </a>
)

export const PRIVACY: LegalDoc = {
  title: 'Privacy Policy',
  intro: (
    <>
      Groceries is a shared grocery list for households, run by an independent developer in Ontario, Canada. This page
      explains what the app keeps about you, why, and what you can do about it. The short version: it keeps only what it
      needs to work, never sells it, and has no ads or analytics.
    </>
  ),
  sections: [
    {
      heading: 'What we collect',
      body: (
        <ul>
          <li>
            <strong>Your account:</strong> your email address, your password (kept only as a secure hash by our sign-in
            provider), and the name you choose to show your household.
          </li>
          <li>
            <strong>Your household's lists:</strong> items with their brands and package sizes, stores, what was bought, used,
            running low or all gone, prices you enter, shopping trips, who logged each entry and when, and household settings
            (its name, how many people eat, your usual shopping day, and the time zone your phone reports when you set it up).
          </li>
          <li>
            <strong>Joining a household:</strong> invite codes, and join requests with the name you give.
          </li>
          <li>
            <strong>Technical basics:</strong> like any website, our providers receive your IP address and browser details
            when you use the app, and use them to deliver it and keep it safe.
          </li>
        </ul>
      ),
    },
    {
      heading: 'What we don’t collect',
      body: <p>Your location, contacts, photos or payment details. There are no ads, no analytics and no tracking tools.</p>,
    },
    {
      heading: 'How we use it',
      body: (
        <ul>
          <li>To run the app: show your lists, keep household phones in sync, and learn how fast your household uses things. That learning uses only your household’s own data, for your household.</li>
          <li>To send account emails: a code to confirm your email address and a code to reset your password. Nothing else, and no marketing.</li>
          <li>To keep the service safe: stop spam sign-ups, abuse and attacks.</li>
        </ul>
      ),
    },
    {
      heading: 'Who can see it',
      body: (
        <ul>
          <li>
            The people in your household see its lists and each other’s names. Someone with an invite code sees your
            household’s name and who invited them, and if you ask to join a household, its owner and admins see the name you
            gave. Nobody else can see your lists.
          </li>
          <li>
            Companies that run parts of the app for us see what they need to do that job: Supabase (the database and
            sign-in, with servers in the United States), Cloudflare (the website and the robot check), and Google (Gmail,
            which sends the code emails).
          </li>
          <li>We would share information only if the law requires it, or to protect someone’s safety.</li>
          <li>We never sell or rent your information.</li>
        </ul>
      ),
    },
    {
      heading: 'Where it’s kept',
      body: (
        <p>
          Your data is stored in the United States (Supabase, Ohio). Cloudflare and Google may process parts of it in other
          countries, whose privacy laws can differ from Canada’s.
        </p>
      ),
    },
    {
      heading: 'On your phone',
      body: (
        <p>
          The app keeps a few things on your device: your sign-in, any logs waiting to sync while you’re offline, the items
          you’ve ticked during a trip, an invite code you opened (until you use it), and settings like click sounds. It also keeps a copy of the app itself so it opens
          fast and works offline. There are no advertising or tracking cookies. The robot check (Cloudflare Turnstile)
          looks at technical signals from your browser to tell people from bots.
        </p>
      ),
    },
    {
      heading: 'How long we keep it',
      body: (
        <p>
          For as long as your account exists. When you delete your account (Household, then Delete Account), your login is
          deleted. If you’re the last person in your household, the household and all its lists are deleted too; otherwise
          the lists stay with the people still in it, including what you added. Our providers may keep short-term logs for a
          limited time, and copies of the code emails we sent you, and of any email you send us, stay in our email account.
        </p>
      ),
    },
    {
      heading: 'Your choices',
      body: (
        <ul>
          <li>See and change most of your information right in the app.</li>
          <li>Delete your account at any time from the Household tab.</li>
          <li>
            Ask us to see, correct or delete your information, or ask anything about privacy, at <Mail />. We’ll answer
            within 30 days.
          </li>
          <li>
            If you’re not happy with our answer, you can contact the Office of the Privacy Commissioner of Canada at
            priv.gc.ca.
          </li>
        </ul>
      ),
    },
    {
      heading: 'Security',
      body: (
        <p>
          Accounts are protected by passwords, emailed confirmation codes and a robot check. Everything travels over an
          encrypted connection, and the database only lets members of a household reach that household’s data. No system is
          perfectly secure, but we work to keep yours safe and will tell you, as the law requires, if a breach puts you at
          risk.
        </p>
      ),
    },
    {
      heading: 'Children',
      body: <p>Groceries is for people 13 and older. If you think a child under 13 has made an account, contact us and we’ll delete it.</p>,
    },
    {
      heading: 'Changes',
      body: <p>If this policy changes, the date at the top changes too. For important changes, we’ll let you know in the app or by email first.</p>,
    },
    {
      heading: 'Contact',
      body: (
        <p>
          Questions or requests: <Mail />.
        </p>
      ),
    },
  ],
}

export const TERMS: LegalDoc = {
  title: 'Terms of Use',
  intro: (
    <>
      These terms are the agreement between you and the developer of Groceries (“we”), an independent developer in Ontario,
      Canada. By creating an account or using Groceries, you agree to them. If you don’t agree, please don’t use the app.
    </>
  ),
  sections: [
    {
      heading: 'Who can use Groceries',
      body: (
        <ul>
          <li>You must be 13 or older. If you’re under the age of majority where you live, you need a parent or guardian’s OK.</li>
          <li>One account per person, with an email address that’s yours. Keep your password safe: you’re responsible for what happens on your account.</li>
        </ul>
      ),
    },
    {
      heading: 'The service',
      body: (
        <p>
          Groceries helps households keep track of groceries and share one shopping list. It’s free. We may change, add or
          remove features, and we may stop offering Groceries. If we plan to shut it down, we’ll try to give you reasonable
          notice first.
        </p>
      ),
    },
    {
      heading: 'Your household and what you put in',
      body: (
        <ul>
          <li>What you add stays yours. You let us store, process and show it only as needed to run Groceries for you and your household. It’s part of the household’s lists, so it stays with the household if you leave or delete your account.</li>
          <li>Everyone in a household can see and change its lists. The owner and admins approve who joins, edit the household’s settings and can remove regular members; the owner can remove anyone.</li>
          <li>Store names in the app are there to help you organize. Groceries isn’t connected to or endorsed by any store.</li>
        </ul>
      ),
    },
    {
      heading: 'Estimates are estimates',
      body: (
        <p>
          Predictions and suggestions come from what your household logs, and they can be wrong. Check anything that really
          matters, especially things you can’t do without, like medicine, baby formula or food for a special diet. Prices are
          what your household entered, not live store prices.
        </p>
      ),
    },
    {
      heading: 'Fair use',
      body: (
        <>
          <p>Please don’t:</p>
          <ul>
            <li>use Groceries to break the law;</li>
            <li>try to get into other people’s accounts or households;</li>
            <li>attack, overload, scrape or reverse-engineer the service, or get around the robot check or limits;</li>
            <li>create accounts automatically, or post spam or harmful content.</li>
          </ul>
          <p>We may suspend or delete accounts that do.</p>
        </>
      ),
    },
    {
      heading: 'Ending things',
      body: (
        <p>
          You can stop using Groceries and delete your account at any time. We may suspend or end your access if you break
          these terms, or to protect the service or other people.
        </p>
      ),
    },
    {
      heading: 'No guarantees',
      body: (
        <p>
          Groceries is provided “as is” and “as available”. As far as the law allows, we don’t promise it will always be
          available, free of mistakes, or that data will never be lost.
        </p>
      ),
    },
    {
      heading: 'Limits on liability',
      body: (
        <p>
          As far as the law allows, we aren’t responsible for indirect losses, or for lost data, food, money or time, and our
          total responsibility for anything to do with Groceries is limited to 50 Canadian dollars. Nothing in these terms
          takes away rights you have under consumer protection law that can’t be limited, including Ontario’s Consumer
          Protection Act.
        </p>
      ),
    },
    {
      heading: 'Which laws apply',
      body: <p>The laws of Ontario and the federal laws of Canada that apply there. Disputes go to the courts of Ontario.</p>,
    },
    {
      heading: 'Changes',
      body: (
        <p>
          If these terms change, the date at the top changes too. For important changes, we’ll let you know in the app or by
          email first. Using Groceries after a change means you accept the new terms.
        </p>
      ),
    },
    {
      heading: 'Contact',
      body: (
        <p>
          Questions about these terms: <Mail />.
        </p>
      ),
    },
  ],
}

/** The text of a document: intro and sections, for a full page or a sheet. */
export function LegalDocument({ doc }: { doc: LegalDoc }) {
  return (
    <div className="legal flex flex-col gap-7">
      <p className="text-body text-label">{doc.intro}</p>
      {doc.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-2">
          <h2 className="text-title3 font-bold">{s.heading}</h2>
          <div className="flex flex-col gap-3 text-body text-label-2">{s.body}</div>
        </section>
      ))}
    </div>
  )
}
