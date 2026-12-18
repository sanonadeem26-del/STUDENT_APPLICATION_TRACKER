import 'dotenv/config';
import process from 'node:process';
import cors from 'cors';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { generateApplicationHandler } from './applicationWriterHandler.js';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set in backend/.env');
}

// Server-side client. Use a publishable key with Supabase RLS policies; never use a service-role key here.
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let privilegedSupabase;

function getPrivilegedSupabase() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) return null;
  if (!privilegedSupabase) {
    privilegedSupabase = createClient(SUPABASE_URL, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return privilegedSupabase;
}

function createUserScopedClient(accessToken) {
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const app = express();
app.use(cors());
app.use(express.json());

async function requireAdmin(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'A valid Supabase access token is required.' });
  }

  const accessToken = match[1];
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
  }

  const userClient = createUserScopedClient(accessToken);
  const { data: adminProfile, error: profileError } = await userClient
    .from('admins')
    .select('id')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError) {
    return res.status(500).json({ error: 'Unable to verify administrator access.' });
  }
  if (!adminProfile) {
    return res.status(403).json({ error: 'Administrator access is required.' });
  }

  req.authenticatedAdmin = data.user;
  return next();
}

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.post('/api/generate-application', generateApplicationHandler);

app.post('/api/admin/teachers', requireAdmin, async (req, res) => {
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
  const teacherNumber = typeof req.body?.teacher_number === 'string' ? req.body.teacher_number.trim() : '';
  const department = typeof req.body?.department === 'string' ? req.body.department.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const temporaryPassword = typeof req.body?.temporary_password === 'string' ? req.body.temporary_password : '';

  if (!fullName || !teacherNumber || !department || !email || !temporaryPassword) {
    return res.status(400).json({ error: 'Full name, teacher number, department, email, and temporary password are required.' });
  }
  if (temporaryPassword.length < 8) {
    return res.status(400).json({ error: 'The temporary password must contain at least 8 characters.' });
  }

  // Do not initialize or use the privileged client until the request has
  // passed both Supabase Auth verification and the admins-table RLS check.
  const adminClient = getPrivilegedSupabase();
  if (!adminClient) {
    return res.status(503).json({ error: 'Teacher account creation is not configured on the backend.' });
  }

  let createdUserId;
  try {
    const { data: createdAuth, error: authCreateError } = await adminClient.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (authCreateError) {
      const alreadyExists = /already|exists|registered/i.test(authCreateError.message || '');
      return res.status(alreadyExists ? 409 : 400).json({
        error: alreadyExists ? 'An Auth account already exists for this email.' : 'Supabase could not create the teacher Auth account.',
      });
    }

    createdUserId = createdAuth.user?.id;
    if (!createdUserId) {
      return res.status(502).json({ error: 'Supabase did not return the new Auth user ID.' });
    }

    const { error: provisionError } = await adminClient.rpc('provision_teacher', {
      p_user_id: createdUserId,
      p_teacher_number: teacherNumber,
      p_full_name: fullName,
      p_department: department,
    });

    if (provisionError) {
      const { error: cleanupError } = await adminClient.auth.admin.deleteUser(createdUserId);
      if (cleanupError) {
        return res.status(500).json({
          error: 'Teacher profile provisioning failed and the new Auth account could not be removed. Contact an administrator to review the incomplete account.',
          partialFailure: true,
        });
      }

      const duplicate = provisionError.code === '23505';
      return res.status(duplicate ? 409 : 500).json({
        error: duplicate
          ? 'That teacher number is already in use. The new Auth account was removed.'
          : 'Teacher profile provisioning failed. The new Auth account was removed.',
      });
    }

    return res.status(201).json({
      teacher: {
        id: createdUserId,
        full_name: fullName,
        teacher_number: teacherNumber,
        department,
        email,
      },
    });
  } catch {
    if (createdUserId) {
      const { error: cleanupError } = await adminClient.auth.admin.deleteUser(createdUserId);
      if (cleanupError) {
        return res.status(500).json({
          error: 'Teacher creation failed and the new Auth account could not be removed. Contact an administrator to review the incomplete account.',
          partialFailure: true,
        });
      }
    }
    return res.status(500).json({ error: 'Teacher account creation failed. Please try again.' });
  }
});

const port = Number(process.env.PORT) || 5000;
app.listen(port, () => {
  console.log(`Backend server listening on port ${port}`);
});
