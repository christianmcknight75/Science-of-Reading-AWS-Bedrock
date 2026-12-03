import { useEffect, type ReactNode } from "react";
import AdminPage from "./admin/AdminPage";
import { AuthProvider, useAuth } from "./app/auth";
import { HelperProvider } from "./app/helper";
import { CurrentClassProvider } from "./lib/currentClass";
import SignIn from "./screens/auth/SignIn";
import ShowcaseAccount from "./screens/auth/ShowcaseAccount";
import { SHOWCASE } from "./api/showcase";
import RequestAccess from "./screens/auth/RequestAccess";
import { AcceptInvite, ForgotPassword, ForgotSent, RequestReceived } from "./screens/auth/Simple";
import { flags } from "./app/flags";
import { Shell, TopBar } from "./app/Shell";
import { href, Link, match, PageTitle, useLocation } from "./app/router";
import { SettingsProvider } from "./app/settings";
import { lazy, Suspense } from "react";
import Answer from "./screens/Answer";
import Group from "./screens/Group";
import Groups from "./screens/Groups";
import NewGroup from "./screens/NewGroup";
import Plan from "./screens/Plan";
import PlanBuilder from "./screens/PlanBuilder";
import Plans from "./screens/Plans";
import Setup from "./screens/Setup";
import PlanCheck from "./screens/PlanCheck";
import SavedItem from "./screens/SavedItem";
import Home from "./screens/Home";
import Refreshers from "./screens/Refreshers";
import SettingsScreen from "./screens/SettingsScreen";
import ClassBoard from "./screens/ClassBoard";
import Stuck from "./screens/Stuck";
import Training from "./screens/Training";
import TrainingTopic from "./screens/TrainingTopic";
import MakeStory from "./screens/MakeStory";
import Activities from "./screens/Activities";
import { ActivityPage, BoardSetup, BoardView, TeacherView } from "./screens/ActivityBoard";
import Behaviors from "./screens/Behaviors";
import Learning from "./screens/Learning";
import YourActivity from "./screens/YourActivity";

const DesignSheet = import.meta.env.DEV ? lazy(() => import("./dev/DesignSheet")) : null;

function NotFound() {
  return (
    <>
      <PageTitle title="Page not found">We couldn&apos;t find that page</PageTitle>
      <p className="mt-3">
        <Link to="/" className="text-primary underline">
          Go back to Home
        </Link>
      </p>
    </>
  );
}

function FlaggedOff({ name }: { name: string }) {
  return (
    <>
      <PageTitle>{name}</PageTitle>
      <p className="mt-3">This part of Reading Helper is not ready yet.</p>
    </>
  );
}

function route(
  path: string,
  query: URLSearchParams,
): { node: ReactNode; board?: boolean; dark?: boolean } {
  void query;
  if (path === "/") return { node: <Home /> };
  if (DesignSheet && path === "/design")
    return {
      node: (
        <Suspense fallback={null}>
          <DesignSheet />
        </Suspense>
      ),
    };
  if (path === "/activities") return { node: <Activities /> };
  const bs = match("/activities/:id/board", path);
  if (bs) return { node: <BoardSetup id={Number(bs.id)} />, board: true, dark: true };
  const bt = match("/activities/:id/board/teacher", path);
  if (bt) return { node: <TeacherView id={Number(bt.id)} />, board: true };
  const bv = match("/activities/:id/board/show", path);
  if (bv) return { node: <BoardView id={Number(bv.id)} />, board: true, dark: true };
  const ap = match("/activities/:id", path);
  if (ap) return { node: <ActivityPage id={Number(ap.id)} /> };
  if (path === "/behaviors") return { node: <Behaviors /> };
  if (path === "/learning") return { node: <Redirect to="/learning/saved" /> };
  const lt = match("/learning/:tab", path);
  if (lt && ["saved", "trainings", "library"].includes(lt.tab))
    return { node: <Learning tab={lt.tab as "saved" | "trainings" | "library"} /> };
  if (path === "/activity") return { node: <YourActivity /> };
  if (path === "/setup") return { node: <Setup /> };
  const old = match("/groups/:rest", path);
  if (path === "/groups" || old)
    return { node: <Redirect to={`/classes${old ? `/${old.rest}` : ""}`} /> };
  if (path === "/classes" || path === "/teaching" || path === "/teaching/classes")
    return { node: <Groups /> };
  if (path === "/classes/new") return { node: <NewGroup /> };
  const edit = match("/classes/:id/edit", path);
  if (edit) return { node: <NewGroup id={Number(edit.id)} /> };
  const grp = match("/classes/:id", path);
  if (grp) return { node: <Group id={Number(grp.id)} key={grp.id} /> };
  if (path === "/plans") return { node: <Plans /> };
  if (path === "/plans/check") return { node: <PlanCheck /> };
  if (path === "/plans/new") return { node: <PlanBuilder /> };
  const pl = match("/plans/:id", path);
  if (pl) return { node: <Plan id={Number(pl.id)} key={pl.id} /> };
  const sv = match("/saved/:id", path);
  if (sv) return { node: <SavedItem id={Number(sv.id)} /> };
  if (path === "/library") return { node: <Redirect to="/learning/library" /> };
  if (path === "/settings") return { node: <SettingsScreen /> };
  if (path === "/board") return { node: <ClassBoard />, board: true };
  if (path === "/training") return { node: <Training /> };
  if (path === "/training/refreshers") return { node: <Refreshers /> };
  const topic = match("/training/topic/:id", path);
  if (topic) return { node: <TrainingTopic id={topic.id} /> };
  if (path === "/teaching/stuck") return { node: <Stuck /> };
  if (path === "/teaching/story") return { node: <MakeStory /> };
  if (path === "/ask") return { node: <Answer /> };
  if (flags.behavior && path === "/behavior") return { node: <FlaggedOff name="Behavior" /> };
  if (flags.progress && path === "/teaching/progress")
    return { node: <FlaggedOff name="Progress" /> };
  return { node: <NotFound /> };
}

const PUBLIC: Record<string, () => ReactNode> = {
  "/signin": () => <SignIn />,
  "/request-access": () => <RequestAccess />,
  "/request-received": () => <RequestReceived />,
  "/forgot-password": () => <ForgotPassword />,
  "/forgot-sent": () => <ForgotSent />,
  "/accept-invite": () => <AcceptInvite />,
};

function NoAccess() {
  return (
    <>
      <PageTitle title="No access">You don&apos;t have access to this page</PageTitle>
      <p className="mt-3">This page is for administrators.</p>
      <p className="mt-3">
        <Link to="/" className="inline-flex min-h-target items-center text-primary underline">
          Go back to Home
        </Link>
      </p>
    </>
  );
}

function Redirect({ to, query }: { to: string; query?: Record<string, string> }) {
  const q = JSON.stringify(query ?? {});
  // replace, so the back button does not return to the address that only redirects
  useEffect(() => window.location.replace(href(to, JSON.parse(q))), [to, q]);
  return null;
}

function Routes() {
  const { path, query } = useLocation();
  const { user, checking } = useAuth();
  const publicRoutes: Record<string, () => ReactNode> = SHOWCASE
    ? {
        "/signin": PUBLIC["/signin"],
        "/register": () => <ShowcaseAccount key="register" />,
        "/forgot-password": () => <ShowcaseAccount key="recover" recovery />,
      }
    : PUBLIC;
  const pub = Object.hasOwn(publicRoutes, path) ? publicRoutes[path] : undefined;

  if (pub) {
    if (user) return <Redirect to="/" />; // already signed in
    return <Shell bare>{pub()}</Shell>;
  }
  if (checking)
    return (
      <Shell bare>
        <p role="status" className="py-10 text-center text-lg">
          Checking your sign-in…
        </p>
      </Shell>
    );
  if (!user) {
    const here = path + (query.toString() ? `?${query}` : "");
    // only plain paths survive as "next" (no query), so it can never become a redirect to elsewhere
    return (
      <Redirect
        to="/signin"
        query={path === "/" ? {} : { next: path.length > 1 ? path : "" }}
        key={here}
      />
    );
  }
  if (path === "/admin")
    return (
      <Shell>
        <TopBar />
        {user.role === "admin" ? <AdminPage /> : <NoAccess />}
      </Shell>
    );
  const { node, board, dark } = route(path, query);
  return (
    <Shell board={board} dark={dark}>
      {node}
    </Shell>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <AuthProvider>
        <HelperProvider>
          <CurrentClassProvider>
            <Routes />
          </CurrentClassProvider>
        </HelperProvider>
      </AuthProvider>
    </SettingsProvider>
  );
}
