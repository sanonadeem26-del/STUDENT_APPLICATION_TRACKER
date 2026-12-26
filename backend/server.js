
import 'dotenv/config';
import process from 'node:process';
import cors from 'cors';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { generateApplicationHandler } from './applicationWriterHandler.js';
import { analyzeApplicationText, generateApplicationSummary } from './aiProviders/ollama.js';
import { extractApplicationPdfDocuments } from './pdfApplicationDocuments.js';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error(
    'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set in backend/.env'
  );
}

// ==========================================
// SUPABASE CLIENTS
// ==========================================

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

let privilegedSupabase;

function getPrivilegedSupabase() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) return null;

  if (!privilegedSupabase) {
    privilegedSupabase = createClient(
      SUPABASE_URL,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }

  return privilegedSupabase;
}

function createUserScopedClient(accessToken) {
  return createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

const app = express();

app.use(cors());
app.use(express.json());

// ==========================================
// HOME ROUTE
// ==========================================

app.get('/', (_req, res) => {
  res.status(200).send(
    'Student Application Tracker Backend is running!'
  );
});

// ==========================================
// ADMIN AUTHENTICATION
// ==========================================

async function requireAdmin(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({
      error: 'A valid Supabase access token is required.',
    });
  }

  try {
    const { data, error } = await supabase.auth.getUser(match[1]);

    if (error || !data.user) {
      return res.status(401).json({
        error: 'Your session is invalid or expired. Please sign in again.',
      });
    }

    const userClient = createUserScopedClient(match[1]);

    const { data: adminProfile, error: profileError } =
      await userClient
        .from('admins')
        .select('id')
        .eq('id', data.user.id)
        .maybeSingle();

    if (profileError) {
      return res.status(500).json({
        error: 'Unable to verify administrator access.',
      });
    }

    if (!adminProfile) {
      return res.status(403).json({
        error: 'Administrator access is required.',
      });
    }

    req.authenticatedAdmin = data.user;

    return next();
  } catch (error) {
    console.error('Admin authentication error:', error.message);

    return res.status(500).json({
      error: 'Unable to verify administrator access.',
    });
  }
}

// ==========================================
// HEALTH CHECK
// ==========================================

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// ==========================================
// TEST AUTHENTICATION
// ==========================================

app.get('/api/test-auth', async (req, res) => {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: 'No bearer token received',
    });
  }

  try {
    const { data, error } = await supabase.auth.getUser(match[1]);

    if (error || !data.user) {
      console.error('TEST AUTH ERROR:', {
        message: error?.message,
        status: error?.status,
        code: error?.code,
      });

      return res.status(401).json({
        success: false,
        message: error?.message || 'User not authenticated',
      });
    }

    return res.json({
      success: true,
      userId: data.user.id,
      email: data.user.email,
    });
  } catch (error) {
    console.error('TEST AUTH FAILED:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Authentication test failed',
    });
  }
});

// ==========================================
// STUDENT: REGISTER WITHOUT EMAIL VERIFICATION
// ==========================================

app.post('/api/student/register', async (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const studentNumber = String(req.body?.student_number || '').trim();
  const department = String(req.body?.department || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const semester = Number(req.body?.semester);

  if (
    !fullName ||
    !studentNumber ||
    !department ||
    !email ||
    !password ||
    !Number.isInteger(semester) ||
    semester < 1
  ) {
    return res.status(400).json({
      error: 'Please provide all required student details.',
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      error: 'Password must contain at least 8 characters.',
    });
  }

  const adminClient = getPrivilegedSupabase();

  if (!adminClient) {
    return res.status(503).json({
      error: 'Student registration is not configured on the backend.',
    });
  }

  let userId;

  try {
    const { data: authData, error: authError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          student_number: studentNumber,
          department,
          semester,
          account_type: 'student',
        },
      });

    if (authError) {
      const duplicate = /already|exists|registered/i.test(
        authError.message || ''
      );

      return res.status(duplicate ? 409 : 400).json({
        error: duplicate
          ? 'An account with this email already exists.'
          : authError.message,
      });
    }

    userId = authData.user?.id;

    if (!userId) {
      return res.status(500).json({
        error: 'Unable to retrieve the new student account.',
      });
    }

    const { error: studentError } = await adminClient
      .from('students')
      .upsert(
        {
          id: userId,
          full_name: fullName,
          email,
          student_number: studentNumber,
          department,
          semester,
        },
        { onConflict: 'id' }
      );

    if (studentError) {
      console.error('Student record creation error:', studentError);

      await adminClient.auth.admin.deleteUser(userId);

      return res.status(500).json({
        error: `Student record creation failed: ${studentError.message}`,
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Student registered successfully. You can now sign in.',
      user: {
        id: userId,
        email,
      },
    });
  } catch (error) {
    console.error('Student registration error:', error);

    if (userId) {
      await adminClient.auth.admin.deleteUser(userId);
    }

    return res.status(500).json({
      error: 'Student registration failed. Please try again.',
    });
  }
});

// ==========================================
// STUDENT: PROFILE RECOVERY
// ==========================================

app.put('/api/student/profile', async (req, res) => {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({
      error: 'Please sign in again.',
    });
  }

  const adminClient = getPrivilegedSupabase();

  if (!adminClient) {
    return res.status(503).json({
      error: 'Student profile recovery is not configured.',
    });
  }

  try {
    const { data: authData, error: authError } =
      await supabase.auth.getUser(match[1]);

    if (authError || !authData.user) {
      return res.status(401).json({
        error: 'Your session is invalid or expired.',
      });
    }

    const user = authData.user;

    const fullName = String(req.body?.full_name || '').trim();
    const studentNumber = String(req.body?.student_number || '').trim();
    const department = String(req.body?.department || '').trim();
    const semester = Number(req.body?.semester);

    if (
      !fullName ||
      !studentNumber ||
      !department ||
      !Number.isInteger(semester) ||
      semester < 1
    ) {
      return res.status(400).json({
        error: 'Please provide all required student details.',
      });
    }

    const { error: saveError } = await adminClient
      .from('students')
      .upsert(
        {
          id: user.id,
          full_name: fullName,
          email: user.email,
          student_number: studentNumber,
          department,
          semester,
        },
        { onConflict: 'id' }
      );

    if (saveError) {
      console.error('Student profile recovery error:', saveError);

      return res.status(500).json({
        error: saveError.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Student profile saved successfully.',
    });
  } catch (error) {
    console.error('Student recovery error:', error);

    return res.status(500).json({
      error: 'Unable to save student profile.',
    });
  }
});

// ==========================================
// AI APPLICATION GENERATION
// ==========================================

app.post(
  '/api/generate-application',
  generateApplicationHandler
);

const APPLICATION_ANALYSIS_CACHE_KIND = 'student-application-analysis';
const applicationAnalysisInFlight = new Map();

function readCachedApplicationAnalysis(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const cache = JSON.parse(value);
    if (
      cache?.kind !== APPLICATION_ANALYSIS_CACHE_KIND ||
      cache.version !== 1 ||
      !cache.analysis ||
      typeof cache.analysis !== 'object'
    ) return null;
    return cache;
  } catch {
    return null;
  }
}

function formatApplicationAnalysis(analysis) {
  const list = items => items.length ? items.map(item => `- ${item}`).join('\n') : '- None identified.';
  return [
    `APPLICATION SUMMARY\n${analysis.application_summary}`,
    `MAIN ISSUE\n${analysis.main_issue}`,
    `DETECTED CATEGORY\n${analysis.detected_category}`,
    `IMPORTANT INFORMATION\n${list(analysis.important_information)}`,
    `MISSING INFORMATION\n${list(analysis.missing_information)}`,
    `UNCLEAR DETAILS\n${list(analysis.unclear_details)}`,
    `SUGGESTED QUESTIONS\n${list(analysis.suggested_questions)}`,
    `RECOMMENDED NEXT STEPS\n${list(analysis.recommended_next_steps)}`,
    `RECOMMENDED URGENCY\n${analysis.urgency_recommendation}`,
    `URGENCY REASONING\n${analysis.urgency_reasoning}`,
  ].join('\n\n');
}

app.post('/api/analyze-application', async (req, res) => {
  const token = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  const requestedApplicationId = req.body?.application_id;
  const applicationId = (
    typeof requestedApplicationId === 'string' ||
    (typeof requestedApplicationId === 'number' && Number.isFinite(requestedApplicationId))
  )
    ? String(requestedApplicationId).trim()
    : '';
  if (!token) return res.status(401).json({ error: 'Sign in to analyze this application.' });
  if (!applicationId) return res.status(400).json({ error: 'An application ID is required.' });

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Your session has expired.' });
    const client = createUserScopedClient(token);
    const userId = authData.user.id;

    const { data: teacher, error: teacherError } = await client
      .from('teachers').select('id').eq('id', userId).maybeSingle();
    if (teacherError) throw teacherError;

    let applicationQuery = client
      .from('applications')
      .select('id, subject, application_type, content, ai_category, ai_summary');
    let adminStudentIds = null;

    if (teacher) {
      applicationQuery = applicationQuery.eq('assigned_to', userId);
    } else {
      const { data: admin, error: adminError } = await client
        .from('department_admins').select('department').eq('id', userId).maybeSingle();
      if (adminError) throw adminError;
      if (!admin) return res.status(403).json({ error: 'A department administrator or teacher account is required.' });

      const { data: students, error: studentError } = await client
        .from('students').select('id').eq('department', admin.department);
      if (studentError) throw studentError;
      adminStudentIds = (students || []).map(student => student.id);
      if (!adminStudentIds.length) return res.status(404).json({ error: 'Application not found in your department.' });
      applicationQuery = applicationQuery.in('student_id', adminStudentIds);
    }

    const { data: application, error: applicationError } = await applicationQuery
      .eq('id', applicationId)
      .maybeSingle();
    if (applicationError) throw applicationError;
    if (!application) return res.status(404).json({ error: 'Application not found in your department or assignment.' });

    const cached = readCachedApplicationAnalysis(application.ai_summary);
    if (cached) {
      return res.json({
        analysis: cached.analysis,
        summary: formatApplicationAnalysis(cached.analysis),
        document_warnings: cached.document_warnings || [],
        cached: true,
      });
    }

    const key = String(application.id);
    let analysisPromise = applicationAnalysisInFlight.get(key);
    if (!analysisPromise) {
      analysisPromise = (async () => {
        const { documentText, documentWarnings } =
          await extractApplicationPdfDocuments(client, application.id);
        const analysis = await analyzeApplicationText({
          ...application,
          document_text: documentText,
          document_notes: documentWarnings.map(item => item.message),
        });

        const adminClient = getPrivilegedSupabase();
        if (!adminClient) throw new Error('Application analysis caching is not configured.');

        const cacheEnvelope = {
          kind: APPLICATION_ANALYSIS_CACHE_KIND,
          version: 1,
          analysis,
          document_warnings: documentWarnings,
          previous_ai_summary: application.ai_summary,
          previous_ai_category: application.ai_category,
        };
        let saveQuery = adminClient
          .from('applications')
          .update({
            ai_category: analysis.detected_category,
            ai_summary: JSON.stringify(cacheEnvelope),
          })
          .eq('id', application.id);

        if (teacher) saveQuery = saveQuery.eq('assigned_to', userId);
        else saveQuery = saveQuery.in('student_id', adminStudentIds);

        const { data: saved, error: saveError } = await saveQuery
          .select('id')
          .maybeSingle();
        if (saveError) throw saveError;
        if (!saved) throw new Error('Application analysis could not be saved.');

        return { analysis, documentWarnings };
      })();
      applicationAnalysisInFlight.set(key, analysisPromise);
    }

    try {
      const { analysis, documentWarnings } = await analysisPromise;
      return res.json({
        analysis,
        summary: formatApplicationAnalysis(analysis),
        document_warnings: documentWarnings,
        cached: false,
      });
    } finally {
      if (applicationAnalysisInFlight.get(key) === analysisPromise) {
        applicationAnalysisInFlight.delete(key);
      }
    }
  } catch (error) {
    console.error('Application analysis failed:', error.message);
    return res.status(502).json({ error: 'Could not analyze this application. Please try again.' });
  }
});

app.post('/api/summarize-applications', async (req, res) => {
  const token = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Sign in to summarize applications.' });

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Your session has expired.' });
    const client = createUserScopedClient(token);
    const userId = authData.user.id;
    let applications = [];

    const { data: teacher, error: teacherError } = await client.from('teachers').select('id').eq('id', userId).maybeSingle();
    if (teacherError) throw teacherError;
    if (teacher) {
      const { data, error } = await client.from('applications').select('id, application_type, subject, content, urgency, status, created_at').eq('assigned_to', userId).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      applications = data || [];
    } else {
      const { data: admin, error: adminError } = await client.from('department_admins').select('department').eq('id', userId).maybeSingle();
      if (adminError) throw adminError;
      if (!admin) return res.status(403).json({ error: 'An admin or teacher account is required.' });
      const { data: students, error: studentError } = await client.from('students').select('id').eq('department', admin.department);
      if (studentError) throw studentError;
      const studentIds = (students || []).map(student => student.id);
      if (studentIds.length) {
        const { data, error } = await client.from('applications').select('id, application_type, subject, content, urgency, status, created_at').in('student_id', studentIds).order('created_at', { ascending: false }).limit(100);
        if (error) throw error;
        applications = data || [];
      }
    }

    const requestedId = typeof req.body?.application_id === 'string' ? req.body.application_id : '';
    if (requestedId) applications = applications.filter(item => item.id === requestedId);
    if (requestedId && applications.length === 0) return res.status(404).json({ error: 'Application not found in your department.' });
    const summary = await generateApplicationSummary(applications);
    return res.json({ summary, application_count: applications.length });
  } catch (error) {
    console.error('Application summary failed:', error.message);
    return res.status(502).json({ error: 'Could not summarize applications. Please try again.' });
  }
});

// ==========================================
// ADMIN: CREATE TEACHER
// Supports multiple teachers and departments
// ==========================================

app.post('/api/admin/teachers', requireAdmin, async (req, res) => {
  const fullName =
    typeof req.body?.full_name === 'string'
      ? req.body.full_name.trim()
      : '';

  const department =
    typeof req.body?.department === 'string'
      ? req.body.department.trim()
      : '';

  const email =
    typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';

  const temporaryPassword =
    typeof req.body?.temporary_password === 'string'
      ? req.body.temporary_password
      : '';

  if (!fullName || !department || !email || !temporaryPassword) {
    return res.status(400).json({
      error: 'Full name, department, email, and password are required.',
    });
  }

  if (temporaryPassword.length < 8) {
    return res.status(400).json({
      error: 'Password must contain at least 8 characters.',
    });
  }

  const adminClient = getPrivilegedSupabase();

  if (!adminClient) {
    return res.status(503).json({
      error: 'Teacher account creation is not configured. Check backend/.env.',
    });
  }

  let createdUserId = null;

  try {
    // 1. Create Supabase Auth account
    const { data: authData, error: authError } =
      await adminClient.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          department,
          account_type: 'teacher',
        },
      });

    if (authError) {
      const duplicate = /already|exists|registered/i.test(
        authError.message || ''
      );

      return res.status(duplicate ? 409 : 400).json({
        error: duplicate
          ? 'An account with this email already exists.'
          : authError.message,
      });
    }

    createdUserId = authData.user?.id;

    if (!createdUserId) {
      return res.status(500).json({
        error: 'Supabase did not return the teacher account ID.',
      });
    }

    // 2. Insert teacher into public.teachers
    const { error: teacherError } = await adminClient
      .from('teachers')
      .insert({
        id: createdUserId,
        full_name: fullName,
        email,
        department,
      });

    if (teacherError) {
      console.error('Teacher profile creation error:', teacherError);

      // Remove Auth account if database insertion fails
      const { error: cleanupError } =
        await adminClient.auth.admin.deleteUser(createdUserId);

      if (cleanupError) {
        console.error('Teacher account cleanup error:', cleanupError);

        return res.status(500).json({
          error: 'Teacher profile creation failed. The incomplete Auth account could not be removed.',
          partialFailure: true,
        });
      }

      const duplicate = teacherError.code === '23505';

      return res.status(duplicate ? 409 : 500).json({
        error: duplicate
          ? 'A teacher with this email or ID already exists.'
          : `Could not save teacher profile: ${teacherError.message}`,
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Teacher account created successfully.',
      teacher: {
        id: createdUserId,
        full_name: fullName,
        email,
        department,
      },
    });

  } catch (error) {
    console.error('Teacher creation error:', error);

    if (createdUserId) {
      const { error: cleanupError } =
        await adminClient.auth.admin.deleteUser(createdUserId);

      if (cleanupError) {
        console.error('Teacher cleanup error:', cleanupError);
      }
    }

    return res.status(500).json({
      error: 'Teacher account creation failed. Please try again.',
    });
  }
});

// ==========================================
// START SERVER
// ==========================================

const port = Number(process.env.PORT) || 5000;

app.listen(port, () => {
  console.log(`Backend server listening on port ${port}`);
});
