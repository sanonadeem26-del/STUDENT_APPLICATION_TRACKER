import { useEffect } from 'react';
import { Outlet, useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';

const portalDetails = {
    student: { login: '/student' },
    teacher: { login: '/teacher' },
    admin: { login: '/admin' },
};

function PortalLeaveGuard({ role }) {
    const location = useLocation();
    const navigate = useNavigate();
    const details = portalDetails[role];

    const blocker = useBlocker(({ nextLocation }) => {
        const path = nextLocation.pathname;

        const stillInPortal = role === 'student'
            ? path === '/sdashboard' ||
            path.startsWith('/sdashboard/') ||
            path === '/my-applications' ||
            path === '/new-application' ||
            path === '/application-preview'
            : role === 'teacher'
                ? path === '/tdashboard' || path.startsWith('/tdashboard/')
                : path === '/admin/dashboard' || path.startsWith('/admin/dashboard/') || path === '/admin/applications' || path === '/admin/teachers';

        return !stillInPortal;
    });

    useEffect(() => {
        if (blocker.state !== 'blocked') return;

        if (!window.confirm('Do you want to log out?')) {
            blocker.reset();
            return;
        }

        let active = true;

        supabase.auth.signOut({ scope: 'local' })
            .then(({ error }) => {
                if (!active) return;

                if (error) {
                    blocker.reset();
                    window.alert('Could not log out. Please try again.');
                    return;
                }

                blocker.proceed();
                navigate(details.login, { replace: true });
            })
            .catch(() => {
                if (!active) return;
                blocker.reset();
                window.alert('Could not log out. Please try again.');
            });

        return () => {
            active = false;
        };
    }, [
        blocker.state,
        blocker.reset,
        blocker.proceed,
        details.login,
        location.hash,
        location.pathname,
        location.search,
        navigate
    ]);

    useEffect(() => {
        if (blocker.state === 'unblocked') {
            sessionStorage.setItem(
                `portal:${role}:lastPath`,
                `${location.pathname}${location.search}${location.hash}`
            );
        }
    }, [
        blocker.state,
        location.hash,
        location.pathname,
        location.search,
        role
    ]);

    return <Outlet />;
}

export default PortalLeaveGuard;
