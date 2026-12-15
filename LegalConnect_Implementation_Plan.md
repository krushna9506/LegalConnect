# LegalConnect Website -- Implementation Plan

**Product:** LegalConnect\
**Purpose:** A professional platform connecting customers with verified
lawyers through lawyer discovery, consultation booking, secure
communication, document sharing, case tracking, and AI-assisted legal
information.

## 1. Product vision

LegalConnect has three role-based experiences:

-   **Customer:** Find legal help, connect with lawyers, manage
    appointments, cases, and documents.
-   **Lawyer:** Manage professional profile, client requests,
    consultations, communication, documents, and case updates.
-   **Admin:** Verify lawyers, manage users, oversee transactions,
    handle reports, and maintain platform quality.

### Product principles

-   Trust and verification should be visible.
-   Each dashboard should show only role-relevant actions.
-   Private information must be accessible only to authorized
    participants.
-   Booking, payment, messaging, and case records need clear states.
-   AI explains legal information; it does not replace a qualified
    lawyer.
-   The interface must work on desktop, tablet, and mobile.

## 2. Roles and permissions

  -----------------------------------------------------------------------
  Role                                Permissions
  ----------------------------------- -----------------------------------
  Guest                               View public pages and lawyer
                                      profiles; register or sign in

  Customer                            Manage own profile, search lawyers,
                                      book and pay, message assigned
                                      lawyer, manage own cases and
                                      documents

  Lawyer                              Manage own profile and
                                      availability, respond to requests,
                                      communicate with assigned clients,
                                      manage authorized matters

  Admin                               Verify lawyers, manage accounts,
                                      oversee bookings and payments,
                                      manage complaints and permitted
                                      reports
  -----------------------------------------------------------------------

### Access-control rules

-   Enforce authorization on the server for every protected resource.
-   A customer must not access another customer's appointment, message,
    case, or document.
-   Lawyers access only assigned clients and matters.
-   Documents are private until explicitly shared.
-   Admin access to confidential content must be restricted and audited.
-   Record sensitive actions in audit logs.

## 3. Website navigation and tabs

### 3.1 Public website

  -----------------------------------------------------------------------
  Page                    Purpose                 Main actions
  ----------------------- ----------------------- -----------------------
  Home                    Explain service and     Find a lawyer, ask a
                          build trust             question, sign in

  Find Lawyers            Browse and filter       Search, filter, open
                          public profiles         profile

  Lawyer Profile          Show verified           Check availability,
                          professional details    book

  How It Works            Explain the customer    Register
                          journey                 

  About                   Explain the platform    Contact, register

  Help / FAQ              Product support         Find answers, contact
                                                  support

  Sign In / Register      Authenticate users      Sign in, create
                                                  account, verify OTP
  -----------------------------------------------------------------------

### 3.2 Customer dashboard

  -----------------------------------------------------------------------
  Tab                     Functionality           Connected modules
  ----------------------- ----------------------- -----------------------
  Home                    Upcoming appointment,   Booking, notifications
                          requests, recent        
                          activity                

  Find Lawyers            Search, filters, lawyer Lawyer directory
                          cards and profiles      

  AI Assistant            Ask legal questions,    AI, legal knowledge
                          view history and        base
                          sources                 

  My Cases                Matters, status,        Case management
                          milestones and next     
                          actions                 

  Appointments            Upcoming/past bookings, Booking, calendar,
                          reschedule and cancel   payment

  Messages                Conversations with      Messaging,
                          assigned lawyers        notifications

  Documents               Private and shared      Document storage,
                          files, upload/download  permissions

  Payments                Transactions, invoices  Payment
                          and refunds             

  Notifications           Booking, message,       Notification
                          document and case       
                          alerts                  

  Profile & Settings      Personal details,       Identity,
                          security and            authentication
                          preferences             
  -----------------------------------------------------------------------

**Recommended customer primary navigation:** Home, Find Lawyers, AI
Assistant, My Cases, Appointments, Messages, Documents, Profile.
Payments and Notifications can be accessed from the top bar or relevant
sections.

### 3.3 Lawyer dashboard

  -----------------------------------------------------------------------
  Tab                                 Functionality
  ----------------------------------- -----------------------------------
  Overview                            Today's appointments, new requests,
                                      active clients, pending tasks

  Requests                            Incoming consultation requests;
                                      accept, reject or request
                                      information

  My Clients                          Assigned client directory and
                                      interaction history

  My Cases                            Assigned matters, status,
                                      milestones and notes

  Calendar                            Availability, appointments and
                                      blocked time

  Messages                            Conversations with authorized
                                      clients

  Documents                           Client-shared and lawyer-uploaded
                                      files

  Earnings                            Consultation payments, invoices and
                                      payout status

  Reviews                             Eligible client feedback

  Profile                             Qualifications, practice areas,
                                      experience, fees and public details

  Settings                            Availability, account security and
                                      preferences
  -----------------------------------------------------------------------

**Recommended lawyer navigation:** Overview, Requests, Clients, My
Cases, Calendar, Messages, Documents, Earnings, Profile.

### 3.4 Admin dashboard

  -----------------------------------------------------------------------
  Tab                                 Functionality
  ----------------------------------- -----------------------------------
  Overview                            Platform activity, user totals,
                                      bookings and payment summaries

  Users                               Customer and lawyer accounts,
                                      status and support actions

  Lawyer Verification                 Review credentials; approve, reject
                                      or request correction

  Lawyers                             Manage public profiles, categories
                                      and reported profiles

  Appointments                        Monitor bookings, cancellations and
                                      operational issues

  Payments                            Transactions, refunds and payout
                                      monitoring

  Content                             Practice-area categories, FAQs and
                                      help content

  Reports                             Aggregate usage, operational and
                                      revenue reports

  Complaints                          Reported accounts, complaints and
                                      disputes

  Settings                            Roles, permissions, system
                                      configuration and audit access
  -----------------------------------------------------------------------

Admin tools must not provide unrestricted access to private
lawyer-client conversations or documents.

## 4. Core end-to-end workflows

### 4.1 Customer registration and login

1.  Customer opens Register and enters contact details.
2.  Backend validates input and checks for an existing account.
3.  Verification code is sent through email or SMS.
4.  Customer submits the code.
5.  Backend verifies it, activates the account, and starts a secure
    session.
6.  Customer completes the profile and enters the customer dashboard.

**Account states:** `unverified`, `active`, `suspended`, `closed`.

Use OTP expiry, rate limits, secure session handling, and account
recovery.

### 4.2 Find lawyer → profile → booking → payment → consultation

1.  Customer searches by name, location, practice area, language,
    availability, or fee.
2.  Backend returns eligible public profiles for active, verified
    lawyers.
3.  Customer opens a profile and reviews credentials, experience,
    practice areas, fees, reviews, and available slots.
4.  Customer chooses consultation type and an available slot.
5.  Backend rechecks availability and temporarily reserves the slot.
6.  Customer confirms booking details and proceeds to payment if
    required.
7.  Payment provider processes the transaction.
8.  Backend verifies payment through a trusted server-side
    webhook/callback.
9.  Booking is confirmed, or the reservation is released if payment
    fails or expires.
10. Customer and lawyer receive confirmation.
11. Authorized appointment chat or meeting details become available.
12. Consultation takes place; invoice and eligible review action become
    available.

**Booking states:** `requested`, `pending_payment`, `confirmed`,
`reschedule_requested`, `cancelled`, `completed`, `no_show`, `expired`.

**Payment states:** `initiated`, `pending`, `succeeded`, `failed`,
`refunded`, `partially_refunded`.

Keep booking and payment status separate. Prevent double booking using
transaction-safe locking or database constraints. Define cancellation,
refund, late-arrival, and no-show rules before launch.

### 4.3 Lawyer registration and verification

1.  Lawyer creates an account and selects the lawyer role.
2.  Lawyer completes professional profile fields.
3.  Lawyer submits professional registration details and required
    evidence.
4.  Documents are stored privately.
5.  Admin receives a verification task.
6.  Admin reviews identity and professional credentials.
7.  Admin approves, rejects, or requests correction with a reason.
8.  Backend records reviewer, timestamp, decision, and evidence
    references.
9.  Approved profile becomes eligible for public listing.
10. Lawyer configures practice areas, fees, consultation modes, and
    availability.

**Verification states:** `draft`, `submitted`, `under_review`,
`correction_required`, `approved`, `rejected`, `suspended`.

Do not show a verified badge or allow public booking before verification
requirements are satisfied.

### 4.4 AI legal assistant

1.  Customer submits a legal question.
2.  Backend checks authentication, usage limits, and input safety.
3.  AI service classifies the query and determines whether retrieval is
    needed.
4.  Retrieval service searches the approved legal knowledge base.
5.  Relevant passages and metadata are supplied to the language model.
6.  Model generates a response grounded in retrieved material where
    available.
7.  Backend returns the answer with source names, links/citations, and
    limitation notice.
8.  Customer can ask a follow-up, save the conversation, or find a
    lawyer.
9.  For case-specific advice, the interface encourages consultation with
    a qualified lawyer.

**AI safeguards:** Do not fabricate statutes, cases, citations, or
outcomes. Show jurisdiction and source dates where available. Explain
when reliable sources are unavailable. Do not claim AI output is legal
representation. Protect confidential data sent to external AI services.

### 4.5 Document upload and lawyer sharing

1.  Customer uploads a document.
2.  Backend validates file type, size, and authorization.
3.  File is scanned and stored in private object storage.
4.  Database stores metadata and a storage key, not a public URL.
5.  Customer selects a case or lawyer and explicitly grants access.
6.  Backend creates a document-access record.
7.  Lawyer receives a notification and opens the file through an
    authorized, time-limited route.
8.  Lawyer can comment or upload a revised version if permitted.
9.  Customer can revoke access where policy allows.
10. Access and permission changes are logged.

### 4.6 Messaging and consultation communication

1.  A conversation is created for an eligible relationship, such as a
    confirmed appointment or assigned matter.
2.  Backend verifies that sender and recipient are authorized.
3.  Message is stored with sender, conversation, timestamp, and
    delivery/read state.
4.  Real-time service delivers it to connected participants.
5.  Offline recipient receives a notification.
6.  Attachments use the secure document workflow, not public links.
7.  Reporting/blocking and support access follow the platform's
    policies.

**Message states:** `sent`, `delivered`, `read`, `failed`.

### 4.7 Case management

1.  An authorized user creates a legal matter under the configured
    workflow.
2.  Customer and assigned lawyer are linked through explicit
    authorization.
3.  Lawyer adds permitted case details, status, next steps, dates, and
    notes.
4.  Customer sees information shared with them.
5.  Relevant changes trigger notifications.
6.  Documents and appointments can be linked to the matter.
7.  Closure records the final status and timestamp.

Distinguish lawyer-entered updates from official court information
unless a verified court-data integration exists.

## 5. Module connection map

  -----------------------------------------------------------------------
  Source                  Destination             Purpose
  ----------------------- ----------------------- -----------------------
  Authentication          All dashboards          Identity, session and
                                                  role

  Customer dashboard      Lawyer directory        Search and profile
                                                  retrieval

  Lawyer directory        Lawyer profile          Public verified details

  Lawyer profile          Availability            Available slots

  Booking                 Payment                 Payment intent and
                                                  result

  Booking                 Notification            Booking confirmation
                                                  and changes

  Booking                 Messaging               Eligible appointment
                                                  conversation

  Customer                Document service        Upload and manage own
                                                  files

  Document service        Lawyer workspace        Permission-based
                                                  sharing

  Lawyer workspace        Case service            Authorized case updates

  Case service            Notification            Matter updates and
                                                  reminders

  AI assistant            Retrieval service       Search approved legal
                                                  sources

  Retrieval service       Legal knowledge base    Passages and source
                                                  metadata

  AI assistant            Lawyer directory        Escalation to
                                                  professional help

  Admin                   Lawyer verification     Review and decision

  Payment service         Admin reporting         Transaction and refund
                                                  status

  Sensitive modules       Audit service           Security and activity
                                                  records
  -----------------------------------------------------------------------

### Architecture diagram

``` mermaid
flowchart TD
    CU[Customer UI] --> API[Backend API]
    LW[Lawyer UI] --> API
    AD[Admin UI] --> API
    API --> AUTH[Authentication and RBAC]
    API --> USER[User and Profile Service]
    API --> LAW[Lawyer Directory and Verification]
    API --> BOOK[Booking and Availability]
    API --> CASE[Case Management]
    API --> MSG[Messaging]
    API --> DOC[Document Service]
    API --> AI[AI Assistant]
    API --> PAY[Payment Service]
    API --> NOTI[Notification Service]
    API --> AUDIT[Audit Logging]
    AUTH --> DB[(PostgreSQL)]
    USER --> DB
    LAW --> DB
    BOOK --> DB
    CASE --> DB
    MSG --> DB
    DOC --> DB
    AI --> DB
    PAY --> DB
    NOTI --> DB
    AUDIT --> DB
    DOC --> STORE[(Private Object Storage)]
    AI --> RET[Retrieval / RAG]
    RET --> KB[(Legal Knowledge Base)]
    PAY --> PG[Payment Gateway]
    NOTI --> EXT[Email / SMS Provider]
    MSG --> RT[Real-time Messaging]
```

## 6. Recommended technology stack

  -----------------------------------------------------------------------
  Layer                   Suggested technology    Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                Next.js, React,         Public site and
                          TypeScript              dashboards

  UI                      Tailwind CSS, shadcn/ui Responsive components

  Backend                 Node.js with NestJS or  APIs and business logic
                          Express                 

  Database                PostgreSQL              Relational application
                                                  data

  ORM                     Prisma                  Database access and
                                                  migrations

  Authentication          Secure sessions or      Login, OTP and sessions
                          managed identity        

  Real-time               Socket.IO or managed    Chat and live updates
                          service                 

  File storage            Private S3-compatible   Documents and
                          storage                 credentials

  AI                      LLM API with RAG        Legal information
                                                  assistant

  Vector search           pgvector or managed     Semantic retrieval
                          vector store            

  Payments                Provider suitable for   Fees and refunds
                          launch jurisdiction     

  Notifications           Email and SMS provider  OTP, alerts and
                                                  reminders

  Video                   Secure meeting provider Remote consultations

  Hosting                 Managed cloud services  Deployment, backups and
                                                  monitoring
  -----------------------------------------------------------------------

Select providers based on privacy, data-residency, legal, pricing, and
operational requirements. Do not store payment-card details directly
unless the platform is specifically designed and certified to do so.

## 7. Database design

  -----------------------------------------------------------------------
  Table                               Important fields
  ----------------------------------- -----------------------------------
  `users`                             `id`, `name`, `email`, `phone`,
                                      `role`, `status`, `created_at`

  `customer_profiles`                 `user_id`, `preferred_language`,
                                      `location`

  `lawyer_profiles`                   `id`, `user_id`, `registration_no`,
                                      `experience_years`, `bio`,
                                      `verification_status`

  `specializations`                   `id`, `name`

  `lawyer_specializations`            `lawyer_id`, `specialization_id`

  `lawyer_verifications`              `id`, `lawyer_id`, `reviewer_id`,
                                      `status`, `reason`, `reviewed_at`

  `lawyer_documents`                  `id`, `lawyer_id`, `storage_key`,
                                      `document_type`, `status`

  `availability_slots`                `id`, `lawyer_id`, `start_at`,
                                      `end_at`, `status`

  `appointments`                      `id`, `customer_id`, `lawyer_id`,
                                      `slot_id`, `status`,
                                      `consultation_type`

  `payments`                          `id`, `appointment_id`,
                                      `provider_reference`, `amount`,
                                      `currency`, `status`

  `invoices`                          `id`, `payment_id`,
                                      `invoice_number`, `issued_at`,
                                      `storage_key`

  `cases`                             `id`, `customer_id`, `lawyer_id`,
                                      `title`, `status`, `created_at`

  `case_events`                       `id`, `case_id`, `actor_id`,
                                      `event_type`, `description`,
                                      `created_at`

  `documents`                         `id`, `owner_id`, `storage_key`,
                                      `file_type`, `size`, `version`

  `document_access`                   `id`, `document_id`, `user_id`,
                                      `permission`, `expires_at`,
                                      `revoked_at`

  `conversations`                     `id`, `customer_id`, `lawyer_id`,
                                      `appointment_id`, `case_id`

  `messages`                          `id`, `conversation_id`,
                                      `sender_id`, `content`,
                                      `created_at`, `read_at`

  `reviews`                           `id`, `appointment_id`,
                                      `customer_id`, `lawyer_id`,
                                      `rating`, `comment`

  `notifications`                     `id`, `user_id`, `type`, `payload`,
                                      `read_at`, `created_at`

  `ai_conversations`                  `id`, `customer_id`, `created_at`

  `ai_messages`                       `id`, `conversation_id`, `role`,
                                      `content`, `created_at`

  `legal_sources`                     `id`, `title`, `jurisdiction`,
                                      `source_url`, `effective_date`,
                                      `metadata`

  `audit_logs`                        `id`, `actor_id`, `action`,
                                      `resource_type`, `resource_id`,
                                      `created_at`
  -----------------------------------------------------------------------

### Database rules

-   Use foreign keys and appropriate unique constraints.
-   Prevent overlapping confirmed slots for a lawyer.
-   Use transactions for booking and payment state changes.
-   Store money as integer minor units (for example, paise) plus
    currency.
-   Store timestamps in UTC and display in the user's timezone.
-   Use retention and deletion workflows where required.
-   Never store raw passwords, OTPs, payment credentials, or public
    document URLs.

## 8. API design outline

Use versioned REST endpoints initially. Validate requests and enforce
authorization server-side.

### Authentication

  Method   Endpoint                     Purpose
  -------- ---------------------------- ----------------
  POST     `/api/v1/auth/register`      Create account
  POST     `/api/v1/auth/login`         Sign in
  POST     `/api/v1/auth/otp/request`   Request OTP
  POST     `/api/v1/auth/otp/verify`    Verify OTP
  POST     `/api/v1/auth/logout`        End session
  GET      `/api/v1/auth/me`            Current user

### Lawyer directory and verification

  --------------------------------------------------------------------------------------------
  Method                  Endpoint                                     Purpose
  ----------------------- -------------------------------------------- -----------------------
  GET                     `/api/v1/lawyers`                            Search eligible lawyers

  GET                     `/api/v1/lawyers/:id`                        View public profile

  PUT                     `/api/v1/lawyers/me`                         Update own profile

  POST                    `/api/v1/lawyers/me/verification`            Submit verification

  GET                     `/api/v1/admin/verifications`                Admin review queue

  POST                    `/api/v1/admin/verifications/:id/decision`   Approve, reject or
                                                                       request correction
  --------------------------------------------------------------------------------------------

### Availability and appointments

  Method   Endpoint                             Purpose
  -------- ------------------------------------ --------------------------------
  GET      `/api/v1/lawyers/:id/availability`   View slots
  PUT      `/api/v1/lawyers/me/availability`    Manage own availability
  POST     `/api/v1/appointments`               Create booking request
  GET      `/api/v1/appointments`               List authorized appointments
  GET      `/api/v1/appointments/:id`           View appointment
  PATCH    `/api/v1/appointments/:id`           Update permitted fields/status
  POST     `/api/v1/appointments/:id/cancel`    Cancel appointment

### Payments

  Method   Endpoint                        Purpose
  -------- ------------------------------- -----------------------------
  POST     `/api/v1/payments/intent`       Create payment intent
  POST     `/api/v1/payments/webhook`      Receive provider event
  GET      `/api/v1/payments`              List permitted transactions
  POST     `/api/v1/payments/:id/refund`   Authorized refund workflow

### Messaging and documents

  Method   Endpoint                               Purpose
  -------- -------------------------------------- -------------------------------
  GET      `/api/v1/conversations`                List authorized conversations
  GET      `/api/v1/conversations/:id/messages`   Load messages
  POST     `/api/v1/conversations/:id/messages`   Send message
  POST     `/api/v1/documents/upload-url`         Request secure upload
  POST     `/api/v1/documents`                    Register file metadata
  GET      `/api/v1/documents`                    List accessible documents
  POST     `/api/v1/documents/:id/share`          Grant access
  POST     `/api/v1/documents/:id/revoke`         Revoke access

### Cases and AI

  Method   Endpoint                                  Purpose
  -------- ----------------------------------------- ------------------------
  GET      `/api/v1/cases`                           List authorized cases
  POST     `/api/v1/cases`                           Create matter
  GET      `/api/v1/cases/:id`                       View authorized matter
  POST     `/api/v1/cases/:id/events`                Add case update
  POST     `/api/v1/ai/conversations`                Create AI conversation
  POST     `/api/v1/ai/conversations/:id/messages`   Submit question
  GET      `/api/v1/ai/conversations`                List own AI history

For production, define request/response schemas, error codes,
pagination, rate limits, idempotency keys, and authorization rules for
every endpoint.

## 9. Professional UI design system

### Visual direction

  Token        Suggested value   Usage
  ------------ ----------------- --------------------------------
  Deep navy    `#142D4E`         Navigation and primary actions
  Muted gold   `#C6A66B`         Small accents
  Off-white    `#F5F6F8`         Page background
  White        `#FFFFFF`         Cards and panels
  Charcoal     `#263238`         Main text
  Muted grey   `#667085`         Secondary text
  Success      `#16865A`         Verified and completed
  Warning      `#B7791F`         Pending
  Error        `#C0392B`         Failed or rejected

### Typography and layout

-   Headings: Inter or Manrope; body and controls: Inter.
-   Use a consistent type scale and readable contrast.
-   Use a 12-column desktop grid, compact sidebar, and top bar.
-   Use cards for appointments, lawyer profiles, and summary metrics.
-   Keep primary actions visually distinct.
-   Provide loading, empty, error, and success states.
-   On mobile, convert tables to readable cards and use touch-friendly
    controls.
-   Keep labels concise and avoid long dashboard paragraphs.

### Example lawyer profile card

``` text
[Profile photo]  Adv. Sample Name       [Verified]
                 Civil & Corporate Law
                 8+ years · Pune

                 Consultation fee: ₹1,000
                 Rating: 4.8 / 5

                 [View Profile] [Check Availability]
```

All sample details are placeholders; production data must come from
verified profiles.

## 10. Security, privacy and legal safeguards

-   Enforce role-based and resource-level authorization on every
    protected endpoint.
-   Use HTTPS and encryption at rest for sensitive data.
-   Store files in private object storage and use short-lived signed
    URLs after authorization.
-   Validate file type, MIME type and size; scan uploads for malware.
-   Protect against SQL injection, XSS, CSRF, IDOR, brute-force login
    and rate abuse.
-   Verify payment webhooks and make processing idempotent.
-   Audit verification decisions, document access, permission changes,
    payments and admin actions.
-   Define retention, deletion, backup and incident-response policies.
-   Obtain appropriate consent before processing or sharing
    personal/confidential information.
-   Review applicable privacy, professional conduct, consumer, payment
    and data-protection requirements for the launch jurisdiction with
    qualified counsel.
-   Display terms, privacy policy, cancellation/refund rules, AI
    limitations and platform disclaimers.
-   Do not claim that the platform or AI guarantees legal outcomes.

## 11. Implementation phases

### Phase 1 -- Foundation

-   Finalize user stories, roles and permissions.
-   Set up repository, environments, database and API conventions.
-   Build design tokens, responsive shell, sidebar and shared
    components.
-   Implement registration, login and profile basics.

**Deliverable:** Working application shell with role-based
authentication.

### Phase 2 -- Lawyer directory and verification

-   Lawyer onboarding and profile editor.
-   Credential upload and private storage.
-   Admin verification queue.
-   Public lawyer search, filters and profile pages.

**Deliverable:** Customers can discover eligible verified lawyers.

### Phase 3 -- Availability, appointments and payments

-   Lawyer availability calendar.
-   Slot reservation and conflict prevention.
-   Booking, cancellation and rescheduling rules.
-   Payment integration, webhook verification and invoices.
-   Booking notifications.

**Deliverable:** Complete consultation booking and payment journey.

### Phase 4 -- Customer-lawyer connection

-   Customer and lawyer dashboards.
-   Authorized conversations and real-time messaging.
-   Document upload, sharing and revocation.
-   Client and case management.
-   Appointment reminders and activity notifications.

**Deliverable:** Customers and lawyers can work together through the
platform.

### Phase 5 -- AI legal assistant

-   Prepare approved legal source collection.
-   Build ingestion, indexing and retrieval pipeline.
-   Add answer generation with source references.
-   Add safety checks, limitations and escalation to lawyer search.
-   Test citation accuracy and unsupported-answer handling.

**Deliverable:** AI assistant that provides sourced legal information
with clear limitations.

### Phase 6 -- Admin, quality and launch

-   Reports, complaints and platform configuration.
-   Accessibility, responsive and cross-browser testing.
-   Security and authorization testing.
-   Backup, monitoring and incident-response setup.
-   Production deployment and operational documentation.

**Deliverable:** Release candidate ready for controlled launch.

## 12. Testing and acceptance criteria

  -----------------------------------------------------------------------
  Area                                Acceptance criteria
  ----------------------------------- -----------------------------------
  Authentication                      Users can register, verify, sign in
                                      and sign out securely

  Roles                               Customer, lawyer and admin
                                      permissions are enforced
                                      server-side

  Verification                        Unapproved lawyers are not shown as
                                      verified or bookable

  Search                              Filters return relevant eligible
                                      lawyer profiles

  Booking                             Conflicting confirmed bookings for
                                      one lawyer slot are prevented

  Payment                             Payment status changes only after
                                      trusted provider confirmation

  Messaging                           Only conversation participants can
                                      read and send messages

  Documents                           Only owners and explicitly
                                      authorized users can access files

  Cases                               Only assigned and permitted users
                                      can view or update matters

  AI                                  Responses show available sources
                                      and do not invent references in
                                      tested cases

  Notifications                       Correct users receive booking and
                                      message alerts

  Admin                               Sensitive actions require
                                      permission and are audited

  Responsive UI                       Core workflows work on mobile,
                                      tablet and desktop
  -----------------------------------------------------------------------

### Essential test scenarios

1.  Customer attempts to open another customer's appointment.
2.  Unverified lawyer attempts to appear in public search.
3.  Two customers try to book the same slot simultaneously.
4.  Payment succeeds but the browser closes before redirect.
5.  Payment webhook is delivered more than once.
6.  Lawyer attempts to open an unshared document.
7.  Customer revokes document access and lawyer tries an old link.
8.  Non-participant tries to open a private conversation.
9.  AI retrieval finds no authoritative source.
10. Admin rejects a lawyer application and the lawyer receives the
    reason.

## 13. Recommended development order

1.  Authentication and role-based dashboards.
2.  Lawyer onboarding and admin verification.
3.  Lawyer directory and profile.
4.  Availability and appointment booking.
5.  Payment and booking notifications.
6.  Customer-lawyer messaging.
7.  Documents and access permissions.
8.  Case management.
9.  AI legal assistant.
10. Reports, operational tools and production hardening.

**Core MVP milestone:** A customer can register, find a verified lawyer,
view availability, book and pay for a consultation, and communicate
securely with that lawyer. Add document workflows, case tracking and AI
assistance after this foundation is stable.

## 14. Final navigation summary

-   **Customer:** Home · Find Lawyers · AI Assistant · My Cases ·
    Appointments · Messages · Documents · Profile
-   **Lawyer:** Overview · Requests · Clients · My Cases · Calendar ·
    Messages · Documents · Earnings · Profile
-   **Admin:** Overview · Users · Verification · Lawyers · Appointments
    · Payments · Reports · Complaints · Settings

Keep top-level navigation short. Place filters, history, invoices,
settings and secondary actions inside the relevant section.

## 15. Decisions to confirm before development

-   Launch jurisdiction and applicable professional/legal requirements.
-   Consultation modes: chat, audio, video, in-person, or combination.
-   Whether payment is required at booking or after lawyer acceptance.
-   Cancellation, refund, rescheduling and no-show policy.
-   Whether a case is created by customer, lawyer, or both.
-   Approved legal sources for the AI knowledge base.
-   Whether AI conversations and uploaded files may be processed by
    external providers.
-   Data retention and deletion periods.
-   Supported languages and accessibility requirements.
-   Hosting, payment and notification providers.

These are product and compliance decisions and should be confirmed
before coding.
