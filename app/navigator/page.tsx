
"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import Link from "next/link";
import { auth } from "../../lib/firebase";

import {
  useAccountEntitlements,
} from "../../lib/useAccountEntitlements";

import {
  useNavigatorJourneyContext,
} from "../../lib/useNavigatorJourneyContext";

import {
  clearNavigatorConversation,
  getNavigatorMessages,
  saveNavigatorMessage,
} from "../../lib/navigatorConversationRepository";

import NavigatorMessageContent from "../../components/navigator/NavigatorMessageContent";

type NavigatorMessage = {
  id: string;
  role: "user" | "navigator";
  text: string;
  publicResultReference?: string;
};

const MAX_PUBLIC_RESULT_REFERENCE_LENGTH = 24000;

const SUGGESTED_QUESTIONS = [
  "What should I focus on next in our autism journey?",
  "How should I prepare for our next school meeting?",
  "What questions should I ask our child's provider?",
  "Can you help me understand the resources that may fit our needs?",
];

const COLORS = {
  background: "#F8FAFC",
  white: "#FFFFFF",
  border: "#E2E8F0",
  heading: "#0F172A",
  text: "#334155",
  secondary: "#475569",
  muted: "#64748B",
  blue: "#2563EB",
};

const panelStyle: CSSProperties = {
  background: COLORS.white,
  border: `1px solid ${COLORS.border}`,
  borderRadius: "18px",
  padding: "20px",
};

const eyebrowStyle: CSSProperties = {
  color: COLORS.blue,
  fontSize: "11px",
  fontWeight: 900,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  marginBottom: "5px",
};

const primaryButtonStyle: CSSProperties = {
  minHeight: "44px",
  padding: "0 20px",
  border: "none",
  borderRadius: "10px",
  background: COLORS.blue,
  color: COLORS.white,
  fontSize: "14px",
  fontWeight: 850,
  cursor: "pointer",
};

const secondaryButtonStyle: CSSProperties = {
  minHeight: "36px",
  padding: "0 13px",
  border: "1px solid #CBD5E1",
  borderRadius: "9px",
  background: COLORS.white,
  color: COLORS.secondary,
  fontSize: "12px",
  fontWeight: 800,
  cursor: "pointer",
};

function formatDisplayValue(
  value: string
): string {
  if (!value) {
    return "";
  }

  return value
    .replace(/[-_]/g, " ")
    .replace(
      /\b\w/g,
      letter => letter.toUpperCase()
    );
}

/*
 * PUBLIC RESEARCH REFERENCES
 *
 * References are opaque client-side values.
 * Only the server verifies their authenticity,
 * ownership, expiration, and research contents.
 */

function normalizePublicResultReference(
  value: unknown
): string | undefined {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length >
      MAX_PUBLIC_RESULT_REFERENCE_LENGTH ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
  ) {
    return undefined;
  }

  return value;
}

function getPreviousPublicResultReference(
  messages: NavigatorMessage[]
): string | undefined {
  /*
   * Only use the most recent Navigator response.
   *
   * Do not automatically resurrect an older
   * research reference after the topic changes.
   */

  const latestNavigatorMessage =
    [...messages]
      .reverse()
      .find(
        message =>
          message.role === "navigator"
      );

  return normalizePublicResultReference(
    latestNavigatorMessage?.publicResultReference
  );
}

function createMessageId(
  role: NavigatorMessage["role"]
): string {
  const randomId =
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}`;

  return `${role}-${randomId}`;
}

function getDisabledStyle(
  disabled: boolean
): CSSProperties {
  return {
    opacity: disabled ? 0.65 : 1,
    cursor: disabled
      ? "not-allowed"
      : "pointer",
  };
}

function getLinkStyle(
  primary = true
): CSSProperties {
  return {
    minHeight: "46px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 20px",
    borderRadius: "10px",
    background: primary
      ? COLORS.blue
      : COLORS.white,
    border: primary
      ? "none"
      : "1px solid #CBD5E1",
    color: primary
      ? COLORS.white
      : COLORS.text,
    fontWeight: 800,
    textDecoration: "none",
  };
}

export default function NavigatorPage() {
  const {
    loading: entitlementLoading,
    error: entitlementError,
    isAuthenticated,
    isPremium,
    isPremiumPlus,
    canUse,
  } = useAccountEntitlements();

  const {
    children,
    selectedChildId,
    selectedChild,
    currentJourney,
    currentUserId,
    loading: journeyContextLoading,
    error: journeyContextError,
    setSelectedChildId,
  } = useNavigatorJourneyContext();

  const [messages, setMessages] =
    useState<NavigatorMessage[]>([]);

  const [question, setQuestion] =
    useState("");

  const [submitting, setSubmitting] =
    useState(false);

  const [notice, setNotice] =
    useState("");

  const [
    conversationLoading,
    setConversationLoading,
  ] = useState(false);

  const [
    clearingConversation,
    setClearingConversation,
  ] = useState(false);

  const [
    loadedConversationKey,
    setLoadedConversationKey,
  ] = useState("");

  const sessionVersionRef =
    useRef(0);

  const activeRequestRef =
    useRef<AbortController | null>(null);

  const operationInProgressRef =
    useRef(false);

  const hasNavigatorAccess =
    useMemo(
      () => canUse("ask_navigator"),
      [canUse]
    );

  const authenticatedUserId =
    auth.currentUser?.uid || "";

  const canAccessConversation =
    !entitlementLoading &&
    !entitlementError &&
    isAuthenticated &&
    isPremium &&
    hasNavigatorAccess &&
    !journeyContextLoading &&
    !journeyContextError &&
    Boolean(authenticatedUserId) &&
    currentUserId === authenticatedUserId;

  const conversationKey =
    canAccessConversation
      ? JSON.stringify([
          authenticatedUserId,
          selectedChildId || null,
        ])
      : "";

  const activeConversationKeyRef =
    useRef(conversationKey);

  activeConversationKeyRef.current =
    conversationKey;

  const conversationReady =
    Boolean(conversationKey) &&
    loadedConversationKey === conversationKey;

  const visibleMessages =
    conversationReady ? messages : [];

  const busy =
    submitting ||
    conversationLoading ||
    clearingConversation ||
    journeyContextLoading ||
    !conversationReady ||
    !canAccessConversation;

  const childName =
    selectedChild
      ?.familyProfile
      ?.childName
      ?.trim() ||
    currentJourney
      ?.familyProfile
      ?.childName
      ?.trim() ||
    "Your child";

  const currentPriority =
    currentJourney?.familyProfile?.priority
      ? formatDisplayValue(
          currentJourney.familyProfile.priority
        )
      : "";

  const journeyStage =
    currentJourney?.stageNumber &&
    currentJourney.stageNumber > 0
      ? currentJourney.stageNumber
      : 1;

  const currentFocusTitle =
    currentJourney
      ?.journey
      ?.currentFocus
      ?.title
      ?.trim() || "";

  const currentFocusExplanation =
    currentJourney
      ?.journey
      ?.currentFocus
      ?.explanation
      ?.trim() || "";

  const currentNextStep =
    currentJourney
      ?.journey
      ?.nextStep
      ?.title
      ?.trim() || "";

  /*
   * SESSION PROTECTION
   */

  function isCurrentSession(
    version: number,
    userId: string,
    key: string
  ): boolean {
    return (
      sessionVersionRef.current === version &&
      auth.currentUser?.uid === userId &&
      activeConversationKeyRef.current === key
    );
  }

  /*
   * LOAD SAVED CONVERSATION
   */

  useEffect(() => {
    let cancelled = false;

    const version =
      ++sessionVersionRef.current;

    activeRequestRef.current?.abort();
    activeRequestRef.current = null;

    operationInProgressRef.current = false;

    setMessages([]);
    setQuestion("");
    setNotice("");
    setSubmitting(false);
    setClearingConversation(false);
    setConversationLoading(false);
    setLoadedConversationKey("");

    const currentUser =
      auth.currentUser;

    if (
      !conversationKey ||
      !currentUser ||
      currentUser.uid !== authenticatedUserId
    ) {
      return;
    }

    const userId =
      currentUser.uid;

    const childId =
      selectedChildId || "";

    const key =
      conversationKey;

    function sessionIsActive(): boolean {
      return (
        !cancelled &&
        sessionVersionRef.current === version &&
        auth.currentUser?.uid === userId &&
        activeConversationKeyRef.current === key
      );
    }

    /*
     * Premium users without a saved child
     * may use an in-memory conversation.
     */

    if (!childId) {
      setLoadedConversationKey(key);
      return;
    }

    setConversationLoading(true);

    async function loadSavedConversation() {
      try {
        const savedMessages =
          await getNavigatorMessages(
            userId,
            childId
          );

        if (!sessionIsActive()) {
          return;
        }

        setMessages(
          savedMessages.map(message => ({
            id: message.id,
            role: message.role,
            text: message.text,

            publicResultReference:
              message.role === "navigator"
                ? normalizePublicResultReference(
                    message.publicResultReference
                  )
                : undefined,
          }))
        );

        setLoadedConversationKey(key);

      } catch {
        if (!sessionIsActive()) {
          return;
        }

        console.error(
          "Unable to load saved Navigator conversation."
        );

        setMessages([]);

        setNotice(
          "We couldn't load the saved Navigator conversation right now. Please refresh the page and try again."
        );

      } finally {
        if (sessionIsActive()) {
          setConversationLoading(false);
        }
      }
    }

    void loadSavedConversation();

    return () => {
      cancelled = true;

      sessionVersionRef.current++;

      activeRequestRef.current?.abort();
      activeRequestRef.current = null;

      operationInProgressRef.current = false;
    };
  }, [
    conversationKey,
    authenticatedUserId,
    selectedChildId,
  ]);

  /*
   * NEW CONVERSATION
   */

  async function startNewConversation() {
    if (
      busy ||
      operationInProgressRef.current
    ) {
      return;
    }

    const currentUser =
      auth.currentUser;

    if (
      !currentUser ||
      currentUser.uid !== authenticatedUserId
    ) {
      setNotice(
        "Your login session has expired. Please log in again."
      );

      return;
    }

    const childId =
      selectedChildId || "";

    const confirmationMessage =
      childId
        ? `Start a new Navigator conversation for ${childName}?\n\nThis will permanently delete the current Navigator conversation for this child. This will not affect their Journey, Journey History, Past Journeys, or other children.`
        : "Start a new Navigator conversation? This will clear your current conversation.";

    if (
      !window.confirm(
        confirmationMessage
      )
    ) {
      return;
    }

    const version =
      sessionVersionRef.current;

    const userId =
      currentUser.uid;

    const key =
      conversationKey;

    operationInProgressRef.current = true;

    setClearingConversation(true);
    setNotice("");

    try {
      if (childId) {
        await clearNavigatorConversation(
          userId,
          childId
        );
      }

      if (
        !isCurrentSession(
          version,
          userId,
          key
        )
      ) {
        return;
      }

      setMessages([]);
      setQuestion("");

      setNotice(
        "A new Navigator conversation is ready."
      );

    } catch {
      if (
        !isCurrentSession(
          version,
          userId,
          key
        )
      ) {
        return;
      }

      console.error(
        "Unable to clear Navigator conversation."
      );

      setNotice(
        "We couldn't start a new conversation right now. Please try again."
      );

    } finally {
      if (
        isCurrentSession(
          version,
          userId,
          key
        )
      ) {
        operationInProgressRef.current = false;
        setClearingConversation(false);
      }
    }
  }

  /*
   * SUBMIT QUESTION
   */

  async function submitQuestion(
    value?: string
  ) {
    if (
      busy ||
      operationInProgressRef.current
    ) {
      return;
    }

    const nextQuestion =
      (value ?? question).trim();

    if (!nextQuestion) {
      setNotice(
        "Enter a question for your Navigator."
      );

      return;
    }

    if (nextQuestion.length > 2000) {
      setNotice(
        "Please keep your question under 2,000 characters."
      );

      return;
    }

    const currentUser =
      auth.currentUser;

    if (
      !currentUser ||
      currentUser.uid !== authenticatedUserId
    ) {
      setNotice(
        "Your login session has expired. Please log in again."
      );

      return;
    }

    const userId =
      currentUser.uid;

    const childId =
      selectedChildId || "";

    const version =
      sessionVersionRef.current;

    const key =
      conversationKey;

    const controller =
      new AbortController();

    activeRequestRef.current =
      controller;

    operationInProgressRef.current =
      true;

    setSubmitting(true);
    setNotice("");

    const userMessage: NavigatorMessage = {
      id: createMessageId("user"),
      role: "user",
      text: nextQuestion,
    };

    const messagesBeforeRequest =
      [...messages];

    /*
     * Retrieve the reference associated with
     * the immediately preceding Navigator answer.
     */

    const publicResultReference =
      getPreviousPublicResultReference(
        messagesBeforeRequest
      );

    setMessages(current => [
      ...current,
      userMessage,
    ]);

    setQuestion("");

    function requestIsActive(): boolean {
      return (
        !controller.signal.aborted &&
        isCurrentSession(
          version,
          userId,
          key
        )
      );
    }

    try {
      if (childId) {
        await saveNavigatorMessage(
          userId,
          childId,
          userMessage
        );
      }

      if (!requestIsActive()) {
        return;
      }

      const idToken =
        await currentUser.getIdToken();

      if (!requestIsActive()) {
        return;
      }

      /*
       * Send the signed reference separately
       * from ordinary conversation history.
       *
       * Never insert the reference into
       * the user's question or message text.
       */

      const response = await fetch(
        "/api/navigator",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",

            Authorization:
              `Bearer ${idToken}`,
          },

          cache: "no-store",

          signal: controller.signal,

          body: JSON.stringify({
            question: nextQuestion,

            childId:
              childId || undefined,

            messages:
              messagesBeforeRequest
                .slice(-6)
                .map(message => ({
                  role: message.role,
                  text: message.text,
                })),

            publicResultReference,
          }),
        }
      );

      const responseText =
        await response.text();

      if (!requestIsActive()) {
        return;
      }

      let data: any = null;

      if (responseText) {
        try {
          data = JSON.parse(responseText);

        } catch {
          console.error(
            "Navigator returned invalid JSON.",
            {
              status: response.status,
            }
          );

          throw new Error(
            "The Navigator returned an invalid response."
          );
        }
      }

      if (response.status === 401) {
        setNotice(
          data?.error ||
          "Your login session has expired. Please log in again."
        );

        return;
      }

      if (response.status === 403) {
        setNotice(
          data?.error ||
          "Ask Your Autivoya Navigator requires a Premium subscription."
        );

        return;
      }

      if (!response.ok) {
        throw new Error(
          data?.error ||
          "The Navigator couldn't respond right now."
        );
      }

      const answer =
        typeof data?.answer === "string"
          ? data.answer.trim()
          : "";

      if (!answer) {
        throw new Error(
          "The Navigator returned an empty response."
        );
      }

      /*
       * Capture the newly issued research reference.
       *
       * Do not reuse the previous reference when
       * the server returns a new answer without one.
       */

      const nextPublicResultReference =
        normalizePublicResultReference(
          data?.publicResultReference
        );

      const navigatorMessage: NavigatorMessage = {
        id: createMessageId("navigator"),
        role: "navigator",
        text: answer,

        ...(nextPublicResultReference
          ? {
              publicResultReference:
                nextPublicResultReference,
            }
          : {}),
      };

      if (!requestIsActive()) {
        return;
      }

      /*
       * Display the successful answer even if
       * saving the conversation fails.
       */

      setMessages(current => [
        ...current,
        navigatorMessage,
      ]);

      if (childId) {
        try {
          await saveNavigatorMessage(
            userId,
            childId,
            navigatorMessage
          );

        } catch {
          if (!requestIsActive()) {
            return;
          }

          console.error(
            "Unable to save Navigator response."
          );

          setNotice(
            "Your Navigator answered, but this response could not be saved. It may not be available after refreshing the page."
          );
        }
      }

    } catch (error) {
      if (!requestIsActive()) {
        return;
      }

      console.error(
        "Navigator request failed."
      );

      setNotice(
        error instanceof Error
          ? error.message
          : "The Navigator couldn't respond right now. Please try again."
      );

    } finally {
      if (
        isCurrentSession(
          version,
          userId,
          key
        )
      ) {
        if (
          activeRequestRef.current ===
          controller
        ) {
          activeRequestRef.current = null;
        }

        operationInProgressRef.current =
          false;

        setSubmitting(false);
      }
    }
  }

  /*
   * ENTITLEMENT LOADING
   */

  if (entitlementLoading) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: COLORS.background,
          padding: "40px 20px",
        }}
      >
        <div
          style={{
            ...panelStyle,
            maxWidth: "760px",
            margin: "0 auto",
            padding: "32px",
            textAlign: "center",
            color: COLORS.secondary,
          }}
        >
          Loading your Navigator...
        </div>
      </main>
    );
  }

  /*
   * GUEST GATE
   */

  if (!isAuthenticated) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: COLORS.background,
          padding: "48px 20px 80px",
        }}
      >
        <div
          style={{
            ...panelStyle,
            maxWidth: "720px",
            margin: "0 auto",
            padding: "36px",
            borderRadius: "20px",
            boxShadow:
              "0 12px 32px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div
            style={{
              fontSize: "34px",
              marginBottom: "16px",
            }}
          >
            🧭
          </div>

          <h1
            style={{
              margin: "0 0 12px",
              color: COLORS.heading,
              fontSize: "32px",
              lineHeight: 1.15,
            }}
          >
            Ask Your Autivoya Navigator
          </h1>

          <p
            style={{
              margin: "0 0 28px",
              color: COLORS.secondary,
              fontSize: "16px",
              lineHeight: 1.7,
            }}
          >
            Your Navigator helps you think through next
            steps, prepare questions, understand resources,
            and make sense of your autism journey.
            Sign in to continue.
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
            }}
          >
            <Link
              href="/login"
              style={getLinkStyle()}
            >
              Log In
            </Link>

            <Link
              href="/signup"
              style={getLinkStyle(false)}
            >
              Create Free Account
            </Link>
          </div>
        </div>
      </main>
    );
  }

  /*
   * PREMIUM GATE
   */

  if (
    !hasNavigatorAccess ||
    !isPremium ||
    entitlementError
  ) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: COLORS.background,
          padding: "48px 20px 80px",
        }}
      >
        <div
          style={{
            ...panelStyle,
            maxWidth: "760px",
            margin: "0 auto",
            padding: "36px",
            borderRadius: "20px",
            boxShadow:
              "0 12px 32px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              padding: "6px 10px",
              borderRadius: "999px",
              background: "#EFF6FF",
              color: "#1D4ED8",
              fontSize: "12px",
              fontWeight: 850,
              marginBottom: "18px",
            }}
          >
            PREMIUM
          </div>

          <h1
            style={{
              margin: "0 0 12px",
              fontSize: "32px",
              color: COLORS.heading,
            }}
          >
            Meet Your Autivoya Navigator
          </h1>

          <p
            style={{
              margin: "0 0 22px",
              color: COLORS.secondary,
              fontSize: "16px",
              lineHeight: 1.7,
            }}
          >
            Ask questions about your journey, get help
            preparing for conversations and meetings,
            and receive guidance informed by the
            information you have saved in Autivoya.
          </p>

          <div
            style={{
              display: "grid",
              gap: "12px",
              marginBottom: "28px",
            }}
          >
            {[
              "Ask questions about what to do next",
              "Prepare for school and provider conversations",
              "Find resources that fit your situation",
              "Connect guidance to your saved Journey",
            ].map(item => (
              <div
                key={item}
                style={{
                  display: "flex",
                  gap: "10px",
                  color: COLORS.text,
                  lineHeight: 1.5,
                }}
              >
                <span>✓</span>
                <span>{item}</span>
              </div>
            ))}
          </div>

          {entitlementError && (
            <div
              style={{
                marginBottom: "20px",
                padding: "12px 14px",
                borderRadius: "10px",
                background: "#FFF7ED",
                color: "#9A3412",
                lineHeight: 1.5,
              }}
            >
              {entitlementError}
            </div>
          )}

          <Link
            href="/pricing"
            style={getLinkStyle()}
          >
            View Premium
          </Link>
        </div>
      </main>
    );
  }

  /*
   * NAVIGATOR EXPERIENCE
   */

  return (
    <main
      style={{
        minHeight: "100vh",
        background: COLORS.background,
        padding: "28px 16px 80px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "1080px",
          margin: "0 auto",
        }}
      >
        {/* HEADER */}

        <section
          style={{
            ...panelStyle,
            marginBottom: "20px",
            padding: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "18px",
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                minWidth: 0,
                flex: "1 1 500px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginBottom: "10px",
                }}
              >
                <div
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "12px",
                    background: COLORS.white,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <img
                    src="/autivoya-mark.png"
                    alt="Autivoya"
                    style={{
                      width: "46px",
                      height: "46px",
                      objectFit: "contain",
                    }}
                  />
                </div>

                <div>
                  <div
                    style={eyebrowStyle}
                  >
                    Autivoya Premium
                  </div>

                  <h1
                    style={{
                      margin: "2px 0 0",
                      color: COLORS.heading,
                      fontSize: "28px",
                      lineHeight: 1.2,
                    }}
                  >
                    Ask Your Autivoya Navigator
                  </h1>
                </div>
              </div>

              <p
                style={{
                  margin: 0,
                  maxWidth: "720px",
                  color: COLORS.secondary,
                  fontSize: "15px",
                  lineHeight: 1.65,
                }}
              >
                Ask questions about your next steps,
                meetings, services, resources, or anything
                you're trying to make sense of along
                your Journey.
              </p>
            </div>

            <div
              style={{
                padding: "8px 12px",
                borderRadius: "999px",
                background: COLORS.background,
                border: `1px solid ${COLORS.border}`,
                color: COLORS.secondary,
                fontSize: "12px",
                fontWeight: 800,
              }}
            >
              {isPremiumPlus
                ? "Premium+"
                : "Premium"}
            </div>
          </div>
        </section>

        {/* FAMILY AND JOURNEY CONTEXT */}

        <section
          style={{
            ...panelStyle,
            marginBottom: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: "16px",
            }}
          >
            <div>
              <div style={eyebrowStyle}>
                Autivoya Navigator Context
              </div>

              <h2
                style={{
                  margin: 0,
                  color: COLORS.heading,
                  fontSize: "20px",
                }}
              >
                Who are we talking about?
              </h2>
            </div>

            {children.length > 0 && (
              <div
                style={{
                  minWidth: "220px",
                  maxWidth: "100%",
                }}
              >
                <label
                  htmlFor="navigator-child"
                  style={{
                    display: "block",
                    marginBottom: "6px",
                    color: COLORS.secondary,
                    fontSize: "12px",
                    fontWeight: 800,
                  }}
                >
                  Child
                </label>

                <select
                  id="navigator-child"
                  value={selectedChildId}
                  disabled={
                    journeyContextLoading ||
                    submitting ||
                    conversationLoading ||
                    clearingConversation
                  }
                  onChange={event => {
                    sessionVersionRef.current++;

                    activeRequestRef.current?.abort();

                    activeConversationKeyRef.current =
                      "";

                    setLoadedConversationKey("");
                    setMessages([]);
                    setQuestion("");
                    setNotice("");

                    setSelectedChildId(
                      event.target.value
                    );
                  }}
                  style={{
                    width: "100%",
                    minHeight: "44px",
                    padding: "0 12px",
                    border: "1px solid #CBD5E1",
                    borderRadius: "10px",
                    background: COLORS.white,
                    color: COLORS.heading,
                    fontSize: "14px",
                  }}
                >
                  {children.map(child => (
                    <option
                      key={child.childId}
                      value={child.childId}
                    >
                      {child.familyProfile
                        ?.childName
                        ?.trim() || "Child"}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {journeyContextLoading && (
            <div
              style={{
                marginTop: "18px",
                padding: "16px",
                borderRadius: "12px",
                background: COLORS.background,
                color: COLORS.muted,
                fontSize: "14px",
              }}
            >
              Loading saved Journey information...
            </div>
          )}

          {!journeyContextLoading &&
            journeyContextError && (
              <div
                style={{
                  marginTop: "18px",
                  padding: "14px",
                  borderRadius: "12px",
                  background: "#FFF7ED",
                  color: "#9A3412",
                  fontSize: "14px",
                  lineHeight: 1.5,
                }}
              >
                {journeyContextError}
              </div>
            )}

          {!journeyContextLoading &&
            !journeyContextError &&
            children.length === 0 && (
              <div
                style={{
                  marginTop: "18px",
                  padding: "16px",
                  borderRadius: "12px",
                  background: COLORS.background,
                  color: COLORS.secondary,
                  lineHeight: 1.6,
                  fontSize: "14px",
                }}
              >
                You do not have a saved child Journey yet.
                You can still use the Navigator, but
                creating and saving a Journey will allow
                it to provide more personalized guidance.
              </div>
            )}

          {!journeyContextLoading &&
            selectedChild &&
            !currentJourney && (
              <div
                style={{
                  marginTop: "18px",
                  padding: "16px",
                  borderRadius: "12px",
                  background: COLORS.background,
                  color: COLORS.secondary,
                  fontSize: "14px",
                  lineHeight: 1.6,
                }}
              >
                <strong>{childName}</strong>{" "}
                does not currently have an active saved
                Journey. The Navigator can still answer
                general questions, but it will not have
                an active Journey to use as personalized
                context.
              </div>
            )}

          {!journeyContextLoading &&
            currentJourney && (
              <div
                style={{
                  marginTop: "18px",
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "12px",
                }}
              >
                {[
                  {
                    label: "Child",
                    value: childName,
                  },
                  {
                    label: "Current Journey",
                    value: `Stage ${journeyStage}`,
                  },
                  {
                    label: "Family Priority",
                    value:
                      currentPriority ||
                      "Not specified",
                  },
                ].map(item => (
                  <div
                    key={item.label}
                    style={{
                      padding: "14px",
                      border: `1px solid ${COLORS.border}`,
                      borderRadius: "12px",
                      background: COLORS.background,
                    }}
                  >
                    <div
                      style={{
                        color: "#94A3B8",
                        fontSize: "11px",
                        fontWeight: 800,
                        textTransform: "uppercase",
                        marginBottom: "5px",
                      }}
                    >
                      {item.label}
                    </div>

                    <div
                      style={{
                        color: COLORS.heading,
                        fontSize: "15px",
                        fontWeight: 800,
                      }}
                    >
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            )}

          {!journeyContextLoading &&
            currentJourney &&
            currentFocusTitle && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "16px",
                  border: "1px solid #DBEAFE",
                  borderRadius: "12px",
                  background: "#F8FBFF",
                }}
              >
                <div style={eyebrowStyle}>
                  Current Focus
                </div>

                <div
                  style={{
                    color: COLORS.heading,
                    fontSize: "16px",
                    fontWeight: 850,
                    marginBottom:
                      currentFocusExplanation
                        ? "6px"
                        : 0,
                  }}
                >
                  {currentFocusTitle}
                </div>

                {currentFocusExplanation && (
                  <div
                    style={{
                      color: COLORS.secondary,
                      fontSize: "13px",
                      lineHeight: 1.6,
                    }}
                  >
                    {currentFocusExplanation}
                  </div>
                )}

                {currentNextStep && (
                  <div
                    style={{
                      marginTop: "12px",
                      paddingTop: "12px",
                      borderTop: "1px solid #DBEAFE",
                      color: COLORS.text,
                      fontSize: "13px",
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>
                      Current next step:
                    </strong>{" "}
                    {currentNextStep}
                  </div>
                )}
              </div>
            )}
        </section>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            gap: "20px",
          }}
        >
          {/* CONVERSATION */}

          <section
            style={{
              background: COLORS.white,
              border: `1px solid ${COLORS.border}`,
              borderRadius: "18px",
              overflow: "hidden",
            }}
          >
            {!conversationLoading &&
              visibleMessages.length > 0 && (
                <div
                  style={{
                    minHeight: "56px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                    padding: "10px 16px",
                    borderBottom:
                      `1px solid ${COLORS.border}`,
                    background: COLORS.white,
                  }}
                >
                  <div
                    style={{
                      color: COLORS.muted,
                      fontSize: "12px",
                      fontWeight: 750,
                    }}
                  >
                    Conversation with Autivoya Navigator
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void startNewConversation()
                    }
                    style={{
                      ...secondaryButtonStyle,
                      ...getDisabledStyle(busy),
                    }}
                  >
                    {clearingConversation
                      ? "Starting..."
                      : "New Conversation"}
                  </button>
                </div>
              )}

            {conversationReady &&
              !conversationLoading &&
              visibleMessages.length === 0 && (
                <div
                  style={{
                    padding: "28px 24px 20px",
                  }}
                >
                  <h2
                    style={{
                      margin: "0 0 8px",
                      color: COLORS.heading,
                      fontSize: "20px",
                    }}
                  >
                    What can I help you with today?
                  </h2>

                  <p
                    style={{
                      margin: "0 0 20px",
                      color: COLORS.muted,
                      fontSize: "14px",
                      lineHeight: 1.6,
                    }}
                  >
                    {currentJourney
                      ? `Ask something about ${childName}'s current Journey or choose a starting question.`
                      : "Choose a starting question or ask something in your own words."}
                  </p>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(min(220px, 100%), 1fr))",
                      gap: "10px",
                    }}
                  >
                    {SUGGESTED_QUESTIONS.map(
                      suggestion => (
                        <button
                          key={suggestion}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void submitQuestion(
                              suggestion
                            )
                          }
                          style={{
                            minHeight: "72px",
                            textAlign: "left",
                            padding: "14px",
                            border: "1px solid #DBEAFE",
                            borderRadius: "12px",
                            background: "#F8FBFF",
                            color: "#1E3A8A",
                            fontSize: "14px",
                            fontWeight: 700,
                            lineHeight: 1.45,
                            ...getDisabledStyle(busy),
                          }}
                        >
                          {suggestion}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

            {(conversationLoading ||
              journeyContextLoading) && (
                <div
                  style={{
                    padding: "24px",
                    minHeight: "180px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: COLORS.muted,
                    fontSize: "14px",
                    fontStyle: "italic",
                  }}
                >
                  Loading saved conversation...
                </div>
              )}

            {visibleMessages.length > 0 && (
              <div
                style={{
                  padding: "24px",
                  display: "grid",
                  gap: "16px",
                  minHeight: "320px",
                }}
              >
                {visibleMessages.map(message => (
                  <div
                    key={message.id}
                    style={{
                      display: "flex",
                      justifyContent:
                        message.role === "user"
                          ? "flex-end"
                          : "flex-start",
                    }}
                  >
                    <div
                      style={{
                        maxWidth: "82%",
                        padding: "13px 15px",
                        borderRadius:
                          message.role === "user"
                            ? "16px 16px 4px 16px"
                            : "16px 16px 16px 4px",
                        background:
                          message.role === "user"
                            ? COLORS.blue
                            : "#F1F5F9",
                        color:
                          message.role === "user"
                            ? COLORS.white
                            : COLORS.text,
                        lineHeight: 1.6,
                        fontSize: "14px",
                        overflowWrap: "anywhere",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {message.role === "navigator" ? (
                        <NavigatorMessageContent
                          text={message.text}
                        />
                      ) : (
                        message.text
                      )}
                    </div>
                  </div>
                ))}

                {submitting && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-start",
                    }}
                  >
                    <div
                      role="status"
                      style={{
                        padding: "13px 15px",
                        borderRadius:
                          "16px 16px 16px 4px",
                        background: "#F1F5F9",
                        color: COLORS.muted,
                        fontSize: "14px",
                        lineHeight: 1.6,
                        fontStyle: "italic",
                      }}
                    >
                      Navigator is thinking...
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* QUESTION INPUT */}

            <div
              style={{
                borderTop:
                  `1px solid ${COLORS.border}`,
                padding: "16px",
              }}
            >
              <label
                htmlFor="navigator-question"
                style={{
                  position: "absolute",
                  width: "1px",
                  height: "1px",
                  padding: 0,
                  margin: "-1px",
                  overflow: "hidden",
                  clip: "rect(0, 0, 0, 0)",
                  whiteSpace: "nowrap",
                  border: 0,
                }}
              >
                Ask Your Autivoya Navigator
              </label>

              <textarea
                id="navigator-question"
                value={question}
                disabled={busy}
                maxLength={2000}
                rows={3}
                onChange={event => {
                  setQuestion(event.target.value);

                  if (notice) {
                    setNotice("");
                  }
                }}
                onKeyDown={event => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();

                    void submitQuestion();
                  }
                }}
                placeholder={
                  currentJourney
                    ? `Ask about ${childName}'s Journey, next steps, meetings, services, or resources...`
                    : "Ask about next steps, meetings, services, resources, or something on your mind..."
                }
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  resize: "vertical",
                  minHeight: "88px",
                  border: "1px solid #CBD5E1",
                  borderRadius: "12px",
                  padding: "12px 14px",
                  color: COLORS.heading,
                  background: busy
                    ? COLORS.background
                    : COLORS.white,
                  fontSize: "16px",
                  lineHeight: 1.5,
                }}
              />

              <div
                style={{
                  marginTop: "10px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    color: "#94A3B8",
                  }}
                >
                  {question.length}/2000
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void submitQuestion()
                  }
                  style={{
                    ...primaryButtonStyle,
                    ...getDisabledStyle(busy),
                  }}
                >
                  {clearingConversation
                    ? "Starting..."
                    : conversationLoading ||
                        journeyContextLoading
                      ? "Loading..."
                      : submitting
                        ? "Sending..."
                        : "Ask Autivoya Navigator"}
                </button>
              </div>

              {notice && (
                <div
                  role="status"
                  style={{
                    marginTop: "10px",
                    padding: "11px 12px",
                    borderRadius: "10px",
                    background:
                      notice ===
                      "A new Navigator conversation is ready."
                        ? "#F0FDF4"
                        : "#FFF7ED",
                    color:
                      notice ===
                      "A new Navigator conversation is ready."
                        ? "#166534"
                        : "#9A3412",
                    fontSize: "13px",
                    lineHeight: 1.5,
                  }}
                >
                  {notice}
                </div>
              )}
            </div>
          </section>

          {/* INFORMATION CARDS */}

          <section
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(240px, 100%), 1fr))",
              gap: "14px",
            }}
          >
            <div
              style={{
                ...panelStyle,
                borderRadius: "16px",
                padding: "18px",
              }}
            >
              <div
                style={{
                  fontSize: "20px",
                  marginBottom: "8px",
                }}
              >
                🗺️
              </div>

              <h3
                style={{
                  margin: "0 0 7px",
                  color: COLORS.heading,
                  fontSize: "16px",
                }}
              >
                Your Journey Matters
              </h3>

              <p
                style={{
                  margin: 0,
                  color: COLORS.muted,
                  fontSize: "13px",
                  lineHeight: 1.6,
                }}
              >
                {currentJourney
                  ? `The Navigator uses ${childName}'s current Journey, priorities, and progress when relevant to make guidance more useful.`
                  : "A saved Journey gives the Navigator more context about your family's current priorities and progress."}
              </p>
            </div>

            <div
              style={{
                ...panelStyle,
                borderRadius: "16px",
                padding: "18px",
              }}
            >
              <div
                style={{
                  fontSize: "20px",
                  marginBottom: "8px",
                }}
              >
                🛡️
              </div>

              <h3
                style={{
                  margin: "0 0 7px",
                  color: COLORS.heading,
                  fontSize: "16px",
                }}
              >
                Guidance, Not a Diagnosis
              </h3>

              <p
                style={{
                  margin: 0,
                  color: COLORS.muted,
                  fontSize: "13px",
                  lineHeight: 1.6,
                }}
              >
                Your Navigator can help you organize
                questions, understand options, and prepare
                for conversations. It does not replace
                medical, legal, educational, or emergency
                professionals.
              </p>
            </div>

            {isPremiumPlus && (
              <div
                style={{
                  ...panelStyle,
                  borderRadius: "16px",
                  padding: "18px",
                }}
              >
                <div
                  style={{
                    fontSize: "20px",
                    marginBottom: "8px",
                  }}
                >
                  🤝
                </div>

                <h3
                  style={{
                    margin: "0 0 7px",
                    color: COLORS.heading,
                    fontSize: "16px",
                  }}
                >
                  Human Navigator Support
                </h3>

                <p
                  style={{
                    margin: 0,
                    color: COLORS.muted,
                    fontSize: "13px",
                    lineHeight: 1.6,
                  }}
                >
                  Premium+ includes access to human
                  Navigator support when your situation
                  needs help beyond the AI Navigator.
                </p>
              </div>
            )}
          </section>

          <div
            style={{
              color: COLORS.muted,
              fontSize: "12px",
              lineHeight: 1.6,
              padding: "0 4px",
            }}
          >
            If you believe someone is in immediate
            danger or experiencing a medical emergency,
            contact emergency services or an appropriate
            qualified professional.
          </div>
        </div>
      </div>
    </main>
  );
}
