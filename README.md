# Student Application Tracker

An AI-powered web application that digitizes and simplifies university student application management. The system enables students to submit and track applications, teachers to review and make decisions, and administrators to manage users and application workflows.

## Overview

The Student Application Tracker provides a centralized platform for managing student applications, reducing manual administrative work, and improving communication between students, teachers, and administrators.

It also integrates AI-powered application analysis using Ollama to help reviewers understand application content and supporting documents.

## Features

### Student Portal
- Student registration and authentication.
- Submit new applications.
- Upload supporting documents and PDF attachments.
- View submitted applications.
- Track application status.
- View teacher decisions and application feedback.
- Receive application notifications.
- View application details and history.

### Teacher Portal
- Secure teacher authentication.
- View assigned applications.
- Access application details and supporting documents.
- Review uploaded PDF documents.
- Generate AI-powered application analysis.
- Review AI-generated summaries and recommendations.
- Approve or reject applications.
- Provide comments and feedback.

### Admin Portal
- Administrative dashboard.
- Manage student and teacher accounts.
- View all applications.
- Assign applications to teachers.
- Monitor application progress.
- Manage application workflows.
- Review application statuses.

### AI-Powered Application Analysis
- Ollama integration for local AI inference.
- PDF text extraction for supported text-based PDF documents.
- AI-generated application summaries.
- Context-aware analysis using application information and document content.
- Evidence-based urgency recommendations.
- Analysis caching to reduce repeated processing.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File Storage | Supabase Storage |
| AI Integration | Ollama |
| AI Model | Qwen3:4b |
| PDF Processing | PDF text extraction |
| Testing | Node.js test runner |
| Version Control | Git, GitHub |

## System Architecture

The application follows a client-server architecture.

1. **Frontend:** React provides separate interfaces for students, teachers, and administrators.
2. **Backend:** Express.js handles server-side operations, application processing, and AI integration.
3. **Database:** Supabase PostgreSQL stores application and user-related records.
4. **Authentication:** Supabase Auth manages user authentication.
5. **Storage:** Supabase Storage stores application attachments.
6. **AI Service:** Ollama processes application information and extracted PDF text to generate analysis.

## Project Structure

```text
STUDENT_APPLICATION_TRACKER/
│
├── backend/
│   ├── aiProviders/
│   │   └── ollama.js
│   ├── test/
│   ├── applicationWriterHandler.js
│   ├── createTeachers.js
│   ├── pdfApplicationDocuments.js
│   ├── server.js
│   └── package.json
│
├── src/
│   ├── components/
│   ├── lib/
│   ├── App.jsx
│   ├── admin.jsx
│   ├── adminTeachers.jsx
│   ├── admindashboard.jsx
│   ├── sdashboard.jsx
│   ├── student.jsx
│   ├── tdashboard.jsx
│   └── ...
│
├── supabase/
│
├── package.json
├── package-lock.json
└── README.md
```

## Installation and Setup

### Prerequisites

Install the following:

- Node.js and npm
- Git
- Supabase account and project
- Ollama

### 1. Clone the Repository

```bash
git clone https://github.com/sanonadeem26-del/STUDENT_APPLICATION_TRACKER.git
```

```bash
cd STUDENT_APPLICATION_TRACKER
```

### 2. Install Frontend Dependencies

```bash
npm install
```

### 3. Install Backend Dependencies

```bash
cd backend
npm install
```

### 4. Configure Environment Variables

Create the required environment files locally. Never commit real credentials.

**Frontend `.env.local`:**

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

**Backend `.env`:**

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

Add any additional environment variables required by the backend's Ollama configuration.

**Important:** Keep service-role keys and other private credentials on the server. Never expose them in frontend environment variables.

### 5. Configure Ollama

Install Ollama and download the configured model.

```bash
ollama pull qwen3:4b
```

Start the Ollama service:

```bash
ollama serve
```

Ensure the backend's Ollama configuration points to the correct local Ollama service.

### 6. Run the Application

Start the backend using the script configured in `backend/package.json`.

Start the frontend using:

```bash
npm run dev
```

The frontend and backend should both be running for the complete application workflow.

## Application Workflow

```text
Student
   |
   v
Submit Application
   |
   v
Upload Supporting Documents
   |
   v
Application Stored in Supabase
   |
   v
Admin Assigns Teacher
   |
   v
Teacher Reviews Application
   |
   v
AI-Assisted Analysis
   |
   v
Teacher Makes Decision
   |
   +----------------------+
   |                      |
   v                      v
 Approved               Rejected
   |                      |
   +----------+-----------+
              |
              v
      Student Notified
              |
              v
      Student Tracks Status
```

## Testing

Backend tests can be executed using the test scripts or commands configured in `backend/package.json`.

The repository includes tests for:

- PDF application document processing.
- Ollama application analysis integration.

Integration tests may require a running Ollama service and appropriate environment configuration.

## Security Considerations

- Supabase handles user authentication.
- Backend service-role credentials must remain private.
- Supabase Row Level Security (RLS) should protect database records.
- Application attachments should remain in private storage.
- Students and teachers should only access records they are authorized to view.
- Never commit `.env`, `.env.local`, teacher credential files, or generated password files.

## Future Improvements

- Email notifications for application updates.
- Advanced application analytics.
- More detailed AI-assisted review capabilities.
- Improved reporting and administrative insights.
- Additional automated testing.

## Contributors

Developed as a university software project.

## License

This project is intended for academic and educational purposes. Add an appropriate open-source license if you plan to distribute it publicly.
