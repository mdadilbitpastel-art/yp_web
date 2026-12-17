/* eslint-disable react/no-unescaped-entities */
'use client'

import React from 'react'
import { useTheme } from '@/context/ThemeContext'
import LegalPageShell, { LegalSection } from './LegalPageShell'
import { AddressLink, EmailLink, Label, WebsiteLink } from './LegalLinks'

function buildSections(): LegalSection[] {
  return [
    {
      id: 'intro',
      title: '',
      content: (
        <>
          Young Professionals UK – Inspiring a New Generation Ltd trading as Young Professionals
          UK take your data rights very seriously. The company is compliant with UK data
          protection law, including the UK General Data Protection Regulation (UK GDPR), the Data
          Protection Act 2018 (as amended by the Data (Use and Access) Act 2025) and the Privacy
          and Electronic Communications Regulations (PECR) (together, the "Data Protection
          Legislation"). These set the standards we must meet whenever we collect, store, use or
          share your personal data.
        </>
      ),
    },
    {
      id: 'scope',
      title: 'Scope of Policy',
      content: (
        <>
          This Privacy Policy forms part of our Terms of Use and applies to your use of our
          website and mobile application (the App). It also applies when you register for or
          attend our events (online or in person, including through online registration forms
          such as SurveyMonkey), take part in our ambassador and creator programmes, receive our
          emails or text messages, or otherwise contact us. These policies come into effect as
          soon as you provide your personal data on our website and / or once you have downloaded
          and accessed a copy of the App onto your mobile device (Device) or accessed any of the
          digital services available through the App or website.{'\n\n'}
          The purpose of this policy is to explain what personal data we collect from you, or that
          you provide to us, how and why we use it, who we share it with, and the rights you have
          over it.{'\n\n'}
          The Data Controller is Young Professionals UK – Inspiring a New Generation Ltd (trading
          as Young Professionals UK) which is registered in the United Kingdom at{' '}
          <AddressLink text='15th Floor, 6 Bevis Marks, London EC3A 7BA' />. Our Company Number is
          09719565. We are registered with the Information Commissioner's Office (ICO) under
          registration number 00012018427.{'\n\n'}
          Any employers accessing our services, that we provide your data to, may also be
          considered data controllers for the purpose of the Data Protection Legislation. In this
          situation, the use of your personal data will be subject to the privacy policy of that
          employer.
        </>
      ),
    },
    {
      id: 'info-we-collect',
      title: 'Information We May Collect From You',
      content: (
        <>
          All personal data you provided us on our website or in the course of use of the App,
          (Submitted information): You may provide us with information about you by completing
          forms on the website or the App, or via other communications (for example, by e-mail or
          chat), including when you:{'\n\n'}
          • Register to use our App{'\n'}
          • Download our App{'\n'}
          • Subscribe to or use our interactive services{'\n'}
          • Share or transmit data through the App's social media links{'\n'}
          • Participate in competitions, surveys or promotions{'\n'}
          • Report user issues within the App{'\n'}
          • Register for or attend our events, online or in person{'\n'}
          • Apply for, or take part in, our ambassador or creator programmes
        </>
      ),
    },
    {
      id: 'info-you-give',
      title: 'The information you give us may include:',
      content: (
        <>
          • Your name{'\n'}
          • Date of birth{'\n'}
          • Ethnicity, Gender, your Socio Economic or Social Mobility status{'\n'}
          • Your address or postcode{'\n'}
          • Your E-mail{'\n'}
          • Your contact telephone number{'\n'}
          • Your nationality{'\n'}
          • Your Preferred work location{'\n'}
          • Your Education{'\n'}
          • Disabilities (if any){'\n'}
          • Previous addresses and postcodes{'\n'}
          • Your Interests and Extra-Curricular activities{'\n'}
          • Any other skills{'\n'}
          • Schools attended{'\n'}
          • University attended{'\n'}
          • Education stage and timing{'\n'}
          • First and acquired languages spoken{'\n'}
          • Work Visa requirements{'\n'}
          • Your prior work experience{'\n'}
          • Your high school qualification and results{'\n'}
          • Degree subjects studied{'\n'}
          • Degree results{'\n'}
          • Selected username and password for the App{'\n'}
          • Dietary and accessibility requirements, when you register for an event{'\n'}
          • Photos and video footage of you taken at our events, where you have given permission{'\n'}
          • If you are an ambassador or creator: your bank details (to pay you), social media handles and the content you post, hours worked, and a headshot photo{'\n\n'}
          We will keep records of any communications with you.
        </>
      ),
    },
    {
      id: 'special-category',
      title: 'Special Category Personal Data',
      content: (
        <>
          Some information you may give us, such as your ethnicity, any disability, and
          health-related accessibility or dietary needs, is "special category" data. We only
          collect it with your explicit consent. We use it to monitor and improve equality of
          opportunity, and to make sure we meet your needs at our events. Giving us this
          information is optional, and you can withdraw your consent at any time by contacting us.
        </>
      ),
    },
    {
      id: 'device-info',
      title: 'Information We May Store About You and Your Device',
      content: (
        <>
          Each time you use the App our system automatically collects important information about
          your device which will include the type of mobile device you use, your mobile network,
          your mobile device's operating system, which mobile browser is being used and your time
          zone setting (Device Information). We may also store details of your usage of the App
          including traffic and location data, (Log Information).
        </>
      ),
    },
    {
      id: 'legal-basis',
      title: 'Our Legal Basis for Using Your Data',
      content: (
        <>
          We only use your personal data where the law allows us to. We rely on:{'\n\n'}
          • Consent – for marketing emails and text messages, sharing your profile with employers, special category data, photos and video at events, and non-essential cookies. You can withdraw your consent at any time.{'\n'}
          • Contract – to manage ambassador and creator agreements, including paying you.{'\n'}
          • Legitimate interests – to run our events and services, keep in touch about opportunities you have signed up for, improve our website and App, and keep them secure.{'\n'}
          • Legal obligation – for example, keeping payment records for tax purposes, or responding to lawful requests.
        </>
      ),
    },
    {
      id: 'how-we-use',
      title: 'How We Use the Information',
      content: (
        <>
          <Label text='Submitted Information:' />{'\n'}
          Your information may be shared with third party employers to filter and select potential
          candidates that they wish to contact regarding potential employment or to contact you.
          Prospective employers may send you push notification messages through the App.{'\n\n'}
          Device Information and Log Information helps us to learn how you use the App, so that we
          can optimise it for your use.{'\n\n'}
          We may combine or associate categories of your information with any other category but
          still treat the information as personal data in accordance with this policy for as long
          as it is combined. We only share your personal information as described in "Disclosure
          of your information" below. We may analyse group information about our users to better
          understand usage trends. We may use your information to send you opportunities and
          events that match your profile and interests.{'\n\n'}
          Your personal data is collated and stored to ensure your efficient use of our App and
          the associated services. When you register, we will ask for your consent to the
          following uses of your personal data:{'\n\n'}
          • Contact by us for the administration of the services provided by our App, to invite you to events and to provide you with information regarding Young Professionals, YoungPro and its associated services.{'\n'}
          • The provision of your personal data to interested third party employers who are advertising job roles via our App.{'\n'}
          • In response to features and tools you use in our App.{'\n'}
          • To aggregate your personal data with other users' personal data into a non-identifiable form in order to carry out analysis of our users for internal business purposes.
        </>
      ),
    },
    {
      id: 'marketing',
      title: 'Marketing Emails and Text Messages',
      content: (
        <>
          With your consent, we will send you emails and text messages about events, work
          experience and job opportunities. You can unsubscribe at any time by using the link in
          our emails, replying STOP to our text messages, or emailing{' '}
          <EmailLink addr='info@young-professionals.uk' />.
        </>
      ),
    },
    {
      id: 'photos-video',
      title: 'Photos and Video at Our Events',
      content: (
        <>
          With your permission, which we ask for when you register, we may take photos and video
          at our events and use them on our website, social media and other marketing. You can
          withdraw your permission at any time by contacting us, although we may not be able to
          remove content that has already been published.
        </>
      ),
    },
    {
      id: 'under-18',
      title: 'Young People Under 18',
      content: (
        <>
          Many of our users are students, and some of our events are open to school and college
          students under 18. If you are under 13, please do not register without your parent's or
          guardian's consent. We take extra care with young people's data and only share it with
          employers where you have asked us to.
        </>
      ),
    },
    {
      id: 'cookies',
      title: 'Cookies and Analytics',
      content: (
        <>
          Our website uses cookies, which are small text files stored on your device.{'\n\n'}
          • Essential cookies: These keep signed-in users logged in and protect our forms against misuse.{'\n'}
          • Analytics cookies: We use Google Analytics to understand how visitors use our website, such as which pages they view, so that we can improve it. Google Analytics sets its own cookies on your device, including cookies named _ga, and this information is processed by Google.{'\n\n'}
          You can block or delete cookies through your browser settings. Blocking essential cookies
          may affect how parts of our website work.
        </>
      ),
    },
    {
      id: 'disclosure',
      title: 'Disclosure of Your Information',
      content: (
        <>
          We share your personal data with:{'\n\n'}
          • Employers and partner organisations, where you have consented to us sharing your profile or you have registered for their event or opportunity.{'\n'}
          • Service providers who process data on our behalf, under contract and only on our instructions: Amazon Web Services (hosting), Google (website analytics), SurveyMonkey (event registration forms).{'\n'}
          • Regulators, law enforcement or other parties, where we are required to by law.{'\n\n'}
          We may disclose all the Submitted Information we collect from you when you register or
          use our App to the third-party employers you have agreed we can share it with, but also
          to other third parties in the event of a sale, merger or other transfer of ownership of
          Young Professionals or to comply with any statutory demands, obligations or legal
          requests.{'\n\n'}
          We may have to disclose your information to enforce or reasonably apply our Terms of Use
          and other agreements or to protect the rights, property or safety of our company and
          customers such as for the purposes of fraud protection and credit risk prevention or
          where we have legal grounds to do so.
        </>
      ),
    },
    {
      id: 'where-stored',
      title: 'Where We Store Your Personal Data',
      content: (
        <>
          We store your personal data with Amazon Web Services (AWS), which acts as our data
          processor. Where any of our service providers transfer your data outside the UK, we make
          sure appropriate safeguards are in place, such as UK adequacy regulations or the UK
          International Data Transfer Agreement.
        </>
      ),
    },
    {
      id: 'retention',
      title: 'How Long We Keep Your Data',
      content: (
        <>
          We only keep your personal data for as long as we need it:{'\n\n'}
          • App account data: while your account is active, and for 2 years after you last use it.{'\n'}
          • Event registration data: 2 years after the event.{'\n'}
          • Ambassador and creator records, including payment details: 6 years after the programme ends, for tax and accounting purposes.{'\n'}
          • Marketing contact details: until you unsubscribe.
        </>
      ),
    },
    {
      id: 'security',
      title: 'Security',
      content: (
        <>
          Young Professionals UK make every effort to comply fully with the Data Protection
          Legislation and to ensure that your personal data is managed in accordance with this
          privacy policy.{'\n\n'}
          The transfer of any information via the internet is not completely secure, so Young
          Professionals UK cannot guarantee the security of your data while it is being sent to the
          App or website. Once Young Professionals UK receive your information, we follow strict
          protocols and security measures to prevent unauthorised access.{'\n\n'}
          We will collect and store your personal data on your Device using various technologies
          such as application data caches and browser web storage.{'\n\n'}
          If you are using a password that enables you to access certain parts of our App, you are
          responsible for the security of the password.
        </>
      ),
    },
    {
      id: 'rights',
      title: 'Your Rights',
      content: (
        <>
          Under the Data Protection Legislation, you have the right to:{'\n\n'}
          • access the personal data we hold about you{'\n'}
          • have inaccurate data corrected{'\n'}
          • have your data erased{'\n'}
          • restrict how we use your data{'\n'}
          • object to how we use your data, including for direct marketing{'\n'}
          • receive your data in a portable format{'\n'}
          • withdraw your consent at any time, where we rely on consent{'\n\n'}
          Should you wish to exercise these rights or have any concerns about how your data is
          being used please make any request to{' '}
          <EmailLink addr='info@young-professionals.uk' />{'\n\n'}
          When collecting your data, we state if we intend to use your data for any external
          purposes or if we intend to disclose your information to any third party for such
          purposes. You will be required to provide your consent to the processing of your
          Submitted Data by checking certain options in our App or registration forms.{'\n\n'}
          If you follow a link from our website or app to any partner, affiliated or advertiser
          related websites, please note that these websites and services that you may access
          through them operate under their own privacy policies. Please check all policies before
          you submit your personal information to these websites or use their services and this
          includes contact information, permissions and location information.
        </>
      ),
    },
    {
      id: 'access',
      title: 'Access to Information',
      content: (
        <>
          The Data Protection Legislation gives you the right to access information held about you
          and Young Professionals UK will comply with all data requests within one month (this can
          be extended by up to two further months for complex requests, and we will tell you if
          so).{'\n\n'}
          <Label text='Please make requests to:' />{'\n'}
          <EmailLink addr='info@young-professionals.uk' />
        </>
      ),
    },
    {
      id: 'complaints',
      title: 'Complaints',
      content: (
        <>
          If you are unhappy with how we have used your personal data, please contact us first at{' '}
          <EmailLink addr='info@young-professionals.uk' />. We will acknowledge your complaint
          within 30 days and respond as quickly as we can. You also have the right to complain to
          the Information Commissioner's Office (ICO) at{' '}
          <WebsiteLink text='ico.org.uk' href='https://ico.org.uk' /> or on 0303 123 1113.
        </>
      ),
    },
    {
      id: 'amendments',
      title: 'Amendments to the Young Professionals UK Policy',
      content: (
        <>
          Amendments will first be published here in our Privacy Terms. If required, we will
          update our users by email or when you next start our App, of significant changes or any
          impact to your privacy interests and rights including requirements to obtain revised or
          additional consent from you regarding collection, transfer and processing of your
          personal data. You may be required to read and approve them to continue your use of our
          App or the Services.
        </>
      ),
    },
    {
      id: 'contact',
      title: 'Contact',
      content: (
        <>
          All questions, suggestions and requests concerning the Young Professionals UK Privacy
          policy are very welcome. Please send them to{' '}
          <EmailLink addr='info@young-professionals.uk' />{'\n\n'}
          Questions about how we use your data? Contact us.
        </>
      ),
    },
  ]
}

export default function PrivacyPolicyContent() {
  const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'
  const mutedColor = isLight ? '#718096' : '#94a3b8'
  const sections = React.useMemo(() => buildSections(), [])

  return (
    <LegalPageShell
      title='Privacy Policy'
      subtitle=''
      sections={sections}
      footer={
        <p
          style={{
            textAlign: 'center',
            color: mutedColor,
            fontSize: 12,
            marginTop: 8,
          }}
        >
          Young Professionals UK: Updated December 2026
        </p>
      }
    />
  )
}
