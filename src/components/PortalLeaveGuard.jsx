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
        const stillInPortal = role === 'student'
            ? nextLocation.pathname === '/sdashboard' || nextLocation.pathname.startsWith('/sdashboard/') || nextLocation.pathname === '/new-application'
            : role === 'teacher'
                ? nextLocation.pathname === '/tdashboard' || nextLocation.pathname.startsWith('/tdashboard/')
                : nextLocation.pathname === '/admin/dashboard' || nextLocation.pathname.startsWith('/admin/dashboard/');
        return !stillInPortal;
    });

    useEffect(() => {
        if (blocker.state !== 'blocked') return;
        if (!window.confirm('Do you want to log out?')) {
            // React Router restores a blocked POP itself. Starting a second
            // replace navigation here races that restoration and can leave
            // the matched route without a rendered outlet.
            blocker.reset();
            return;
        }

        let active = true;
        supabase.auth.signOut({ scope: 'local' }).then(({ error }) => {
            if (!active) return;
            if (error) {
                blocker.reset();
                window.alert('Could not log out. Please try again.');
                return;
            }
            blocker.proceed();
            navigate(details.login, { replace: true });
        }).catch(() => {
            if (!active) return;
            blocker.reset();
            window.alert('Could not log out. Please try again.');
        });
        return () => { active = false; };
    }, [blocker.state, blocker.reset, blocker.proceed, details.login, location.hash, location.pathname, location.search, navigate]);

    // Keep the latest portal URL available for a failed sign-out recovery.
    useEffect(() => {
        if (blocker.state === 'unblocked') sessionStorage.setItem(`portal:${role}:lastPath`, `${location.pathname}${location.search}${location.hash}`);
    }, [blocker.state, location.hash, location.pathname, location.search, role]);

    return <Outlet />;
}

export default PortalLeaveGuard;
