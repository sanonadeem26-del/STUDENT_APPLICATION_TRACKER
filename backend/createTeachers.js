
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';

const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    }
);

const teachers = JSON.parse(
    fs.readFileSync('./teachers.json', 'utf8')
);

async function createTeachers() {
    const credentials = [];

    for (const teacher of teachers) {
        let createdUserId = null;

        try {
            const email = teacher.email.trim().toLowerCase();

            // Check whether teacher already exists in the table
            const { data: existingTeacher, error: checkError } =
                await supabase
                    .from('teachers')
                    .select('id, email')
                    .ilike('email', email)
                    .maybeSingle();

            if (checkError) throw checkError;

            if (existingTeacher) {
                console.log(`SKIPPED: ${email} already exists in teachers table.`);
                continue;
            }

            // Generate temporary password
            const temporaryPassword =
                randomBytes(18).toString('base64url') + 'Aa1!';

            // Create Supabase Auth account
            const { data: authData, error: authError } =
                await supabase.auth.admin.createUser({
                    email,
                    password: temporaryPassword,
                    email_confirm: true,
                    user_metadata: {
                        full_name: teacher.full_name,
                        department: teacher.department,
                        account_type: 'teacher'
                    }
                });

            if (authError) throw authError;

            createdUserId = authData.user.id;

            // Create matching teacher table record
            const { error: insertError } = await supabase
                .from('teachers')
                .insert({
                    id: createdUserId,
                    full_name: teacher.full_name,
                    email,
                    department: teacher.department
                });

            if (insertError) throw insertError;

            credentials.push({
                name: teacher.full_name,
                email,
                password: temporaryPassword
            });

            console.log(`CREATED: ${email}`);

        } catch (error) {
            console.error(`FAILED: ${teacher.email}`, error.message);

            // Roll back Auth account if database insertion failed
            if (createdUserId) {
                await supabase.auth.admin.deleteUser(createdUserId);
            }
        }
    }

    fs.writeFileSync(
        './teacher-credentials.json',
        JSON.stringify(credentials, null, 2)
    );

    console.log('\nTeacher creation process finished.');
    console.log('Credentials saved in teacher-credentials.json');
}

createTeachers();
