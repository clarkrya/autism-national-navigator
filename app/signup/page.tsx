"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

import {
  useRouter,
  useSearchParams,
} from "next/navigation";

import {
  createUserWithEmailAndPassword,
  deleteUser,
  signOut,
  validatePassword,
} from "firebase/auth";

import {
  doc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../../lib/firebase";

import {
  getPendingJourney,
  clearPendingJourney,
} from "../../lib/journeyStorage";

/*
 * ============================================================
 * AUTIVOYA — SIGNUP PAGE
 * ============================================================
 */

const BRAND = {
  navy: "#204D6A",
  darkNavy: "#173B52",
  teal: "#58AAA7",
  darkTeal: "#278482",
  gold: "#F7AD3F",
  lightTeal: "#EAF6F5",
  background: "#F7FAFB",
  white: "#FFFFFF",
  muted: "#647B8B",
  border: "#DCE7EC",
};

/*
 * ============================================================
 * PASSWORD POLICY
 * ============================================================
 */

const PASSWORD_POLICY = {
  minLength: 12,
  maxLength: 128,
};

const SPECIAL_CHARACTERS =
  "^$*.[]{}()?-\"!@#%&/\\,><':;|_~`+=";

function getPasswordRequirements(password: string) {
  return [
    {
      label: "At least 12 characters",
      met: password.length >= PASSWORD_POLICY.minLength,
    },
    {
      label: "No more than 128 characters",
      met:
        password.length > 0 &&
        password.length <= PASSWORD_POLICY.maxLength,
    },
    {
      label: "One uppercase letter (A–Z)",
      met: /[A-Z]/.test(password),
    },
    {
      label: "One lowercase letter (a–z)",
      met: /[a-z]/.test(password),
    },
    {
      label: "One number (0–9)",
      met: /[0-9]/.test(password),
    },
    {
      label: "One special character (such as !, @, #, $)",
      met: Array.from(password).some((character) =>
        SPECIAL_CHARACTERS.includes(character)
      ),
    },
  ];
}

/*
 * ============================================================
 * LEGAL DOCUMENT VERSIONS
 * ============================================================
 */

const LEGAL_VERSIONS = {
  termsOfService: "1.0",
  privacyPolicy: "1.0",
};

/*
 * ============================================================
 * SAFE RETURN DESTINATION
 * ============================================================
 */

function getSafeReturnTo(
  value: string | null
): string {
  const fallback = "/journey";

  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(value)
  ) {
    return fallback;
  }

  return value;
}

/*
 * ============================================================
 * SHARED FIELD STYLES
 * ============================================================
 */

const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: 7,
  color: BRAND.navy,
  fontSize: 14,
  fontWeight: 700,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "13px 14px",
  borderRadius: 10,
  border: `1px solid ${BRAND.border}`,
  background: BRAND.white,
  fontSize: 16,
  color: BRAND.darkNavy,
  outlineColor: BRAND.teal,
};

const legalLinkStyle: React.CSSProperties = {
  color: BRAND.darkTeal,
  fontWeight: 700,
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

const passwordToggleStyle: React.CSSProperties = {
  position: "absolute",
  right: 12,
  top: "50%",
  transform: "translateY(-50%)",
  border: "none",
  background: "transparent",
  color: BRAND.darkTeal,
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
  padding: "6px 4px",
};

/*
 * ============================================================
 * SIGNUP PAGE
 * ============================================================
 */

export default function SignupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const returnTo = getSafeReturnTo(
    searchParams.get("returnTo")
  );

  /*
   * FAMILY TEAM INVITATION DETECTION
   */

  const isFamilyInvitation =
    returnTo === "/family-organizer/invitations" ||
    returnTo.startsWith(
      "/family-organizer/invitations?"
    ) ||
    returnTo.startsWith(
      "/family-organizer/invitations/"
    );

  /*
   * FORM STATE
   */

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [
    showConfirmPassword,
    setShowConfirmPassword,
  ] = useState(false);

  const [legalAccepted, setLegalAccepted] =
    useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  /*
   * PASSWORD VALIDATION STATE
   */

  const passwordRequirements =
    getPasswordRequirements(password);

  const requirementsMet =
    passwordRequirements.filter(
      (requirement) => requirement.met
    ).length;

  const passwordValid =
    passwordRequirements.every(
      (requirement) => requirement.met
    );

  const passwordsMatch =
    confirmPassword.length > 0 &&
    password === confirmPassword;

  const passwordProgress =
    (requirementsMet /
      passwordRequirements.length) *
    100;

  const passwordStatus = !password
    ? "Password requirements"
    : passwordValid
      ? "All password requirements met"
      : `${requirementsMet} of ${passwordRequirements.length} requirements met`;

  const passwordStatusColor = !password
    ? BRAND.muted
    : passwordValid
      ? "#15803D"
      : requirementsMet >= 4
        ? "#B45309"
        : "#B91C1C";

  const canSubmit =
    !loading &&
    legalAccepted &&
    email.trim().length > 0 &&
    passwordValid &&
    passwordsMatch;

  /*
   * NAVIGATION
   */

  const backLabel =
    returnTo === "/community"
      ? "← Back to Community"
      : returnTo.startsWith("/community/")
        ? "← Back to Conversation"
        : isFamilyInvitation
          ? "← Back to Invitations"
          : "← Back";

  const loginUrl =
    `/login?returnTo=${encodeURIComponent(returnTo)}`;

  function handleBack() {
    router.replace(returnTo);
  }

  /*
   * ============================================================
   * SIGN UP
   * ============================================================
   */

  async function handleSignup(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setError("");

    /*
     * LEGAL ACCEPTANCE VALIDATION
     */

    if (!legalAccepted) {
      setError(
        "Please confirm that you are at least 18 years old, agree to the Terms of Service, and acknowledge the Privacy Policy."
      );
      return;
    }

    /*
     * LOCAL PASSWORD VALIDATION
     */

    if (!passwordValid) {
      setError(
        "Please create a password that meets all of the listed security requirements."
      );
      return;
    }

    if (!passwordsMatch) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      /*
       * FIREBASE PASSWORD POLICY VALIDATION
       */

      const passwordValidation =
        await validatePassword(auth, password);

      if (!passwordValidation.isValid) {
        setError(
          "Your password does not meet Autivoya's current security requirements. Please choose another password."
        );
        return;
      }

      /*
       * CREATE FIREBASE ACCOUNT
       */

      const credential =
        await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );

      const user = credential.user;

      /*
       * ========================================================
       * RECORD LEGAL ACCEPTANCE
       * ========================================================
       */

      try {
        await setDoc(
          doc(db, "users", user.uid),
          {
            legalAcceptance: {
              ageRequirementConfirmed: true,
              termsAccepted: true,
              privacyAcknowledged: true,
              termsVersion:
                LEGAL_VERSIONS.termsOfService,
              privacyVersion:
                LEGAL_VERSIONS.privacyPolicy,
              acceptedAt: serverTimestamp(),
              acceptanceMethod: "signup",
            },
          },
          {
            merge: true,
          }
        );
      } catch (legalError) {
        console.error(
          "Unable to record legal acceptance:",
          legalError
        );

        /*
         * ROLL BACK INCOMPLETE REGISTRATION
         */

        try {
          await deleteUser(user);

          setError(
            "We couldn't complete your registration. Please try again."
          );
        } catch (rollbackError) {
          console.error(
            "Unable to roll back account creation:",
            rollbackError
          );

          try {
            await signOut(auth);
          } catch (signOutError) {
            console.error(
              "Unable to sign out:",
              signOutError
            );
          }

          setError(
            "Your account could not be fully registered. Please contact Autivoya support before continuing."
          );
        }

        return;
      }

      /*
       * CHECK FOR PENDING JOURNEY
       *
       * Invitation-based registration must not
       * create a separate Journey.
       */

      const pendingJourney = isFamilyInvitation
        ? null
        : getPendingJourney();

      /*
       * SAVE PENDING JOURNEY
       */

      if (pendingJourney) {
        try {
          const journeyRef = doc(
            db,
            "users",
            user.uid,
            "journeys",
            "current"
          );

          await setDoc(
            journeyRef,
            {
              familyProfile:
                pendingJourney.familyProfile,
              journey:
                pendingJourney.personalizedJourney,
              updatedAt: Date.now(),
              createdBy: user.uid,
            },
            {
              merge: true,
            }
          );

          clearPendingJourney();
        } catch (saveError) {
          console.error(
            "Unable to save pending journey after signup:",
            saveError
          );

          setError(
            "Your account was created, but we couldn't save your journey yet. Your journey is still being kept temporarily. Please try again."
          );

          return;
        }
      }

      /*
       * RETURN TO ORIGINAL PAGE
       */

      router.replace(returnTo);
    } catch (error: unknown) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error
      ) {
        const code = String(
          (error as { code?: unknown }).code
        );

        console.error("Signup error code:", code);

        switch (code) {
          case "auth/email-already-in-use":
            setError(
              "We couldn't create an account with these details. If you already have an account, try logging in or resetting your password."
            );
            break;

          case "auth/invalid-email":
            setError(
              "Please enter a valid email address."
            );
            break;

          case "auth/weak-password":
          case "auth/password-does-not-meet-requirements":
            setError(
              "Your password does not meet the security requirements. Please review the password checklist."
            );
            break;

          case "auth/operation-not-allowed":
            setError(
              "Email and password accounts are not currently enabled."
            );
            break;

          case "auth/too-many-requests":
            setError(
              "Too many attempts. Please wait a few minutes before trying again."
            );
            break;

          case "auth/network-request-failed":
            setError(
              "Unable to connect. Please check your internet connection and try again."
            );
            break;

          default:
            setError(
              "We couldn't create your account right now. Please try again."
            );
        }
      } else {
        setError(
          "We couldn't create your account right now. Please try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  /*
   * ============================================================
   * PAGE
   * ============================================================
   */

  return (
    <main
      style={{
        minHeight: "calc(100vh - 120px)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        padding: "60px 24px",
        background:
          "linear-gradient(180deg, #F7FAFB 0%, #FFFFFF 100%)",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: 480,
          boxSizing: "border-box",
          background: BRAND.white,
          border: `1px solid ${BRAND.border}`,
          borderRadius: 22,
          padding: "36px 28px",
          boxShadow:
            "0 12px 35px rgba(23, 59, 82, 0.07)",
        }}
      >
        {/* HEADER */}

        <div
          style={{
            textAlign: "center",
            marginBottom: 30,
          }}
        >
          <div
            style={{
              width: 60,
              height: 60,
              margin: "0 auto 14px",
              borderRadius: 18,
              background: BRAND.lightTeal,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid #D1EAE8",
            }}
          >
            <img
              src="/autivoya-mark.png"
              alt="Autivoya"
              style={{
                width: 48,
                height: 48,
                objectFit: "contain",
              }}
            />
          </div>

          <h1
            style={{
              margin: 0,
              color: BRAND.darkNavy,
              fontSize: 32,
              lineHeight: 1.2,
              fontWeight: 800,
            }}
          >
            Create Your Free Account
          </h1>

          <p
            style={{
              marginTop: 12,
              marginBottom: 0,
              color: BRAND.muted,
              fontSize: 16,
              lineHeight: 1.6,
            }}
          >
            Save your personalized Autivoya Journey
            and come back to it anytime.
          </p>
        </div>

        {/* ERROR */}

        {error && (
          <div
            role="alert"
            style={{
              marginBottom: 20,
              padding: "13px 15px",
              borderRadius: 10,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#B91C1C",
              fontSize: 14,
              lineHeight: 1.5,
            }}
          >
            {error}
          </div>
        )}

        {/* FORM */}

        <form onSubmit={handleSignup}>

          {/* EMAIL */}

          <div style={{ marginBottom: 18 }}>
            <label
              htmlFor="email"
              style={labelStyle}
            >
              Email
            </label>

            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              required
              disabled={loading}
              placeholder="you@example.com"
              style={inputStyle}
            />
          </div>

          {/* PASSWORD */}

          <div style={{ marginBottom: 18 }}>
            <label
              htmlFor="password"
              style={labelStyle}
            >
              Password
            </label>

            <div style={{ position: "relative" }}>
              <input
                id="password"
                name="password"
                type={
                  showPassword
                    ? "text"
                    : "password"
                }
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                required
                minLength={
                  PASSWORD_POLICY.minLength
                }
                maxLength={
                  PASSWORD_POLICY.maxLength
                }
                disabled={loading}
                placeholder="Create a secure password"
                aria-describedby="password-requirements"
                style={{
                  ...inputStyle,
                  paddingRight: 65,
                }}
              />

              <button
                type="button"
                onClick={() =>
                  setShowPassword((current) => !current)
                }
                disabled={loading}
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
                style={passwordToggleStyle}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            {/* PASSWORD REQUIREMENTS INDICATOR */}

            <div
              id="password-requirements"
              style={{
                marginTop: 14,
                padding: 15,
                borderRadius: 10,
                border: `1px solid ${BRAND.border}`,
                background: BRAND.background,
              }}
            >
              <div
                aria-live="polite"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: passwordStatusColor,
                  marginBottom: 9,
                }}
              >
                {passwordStatus}
              </div>

              <div
                role="progressbar"
                aria-label="Password requirements met"
                aria-valuemin={0}
                aria-valuemax={
                  passwordRequirements.length
                }
                aria-valuenow={requirementsMet}
                style={{
                  height: 6,
                  borderRadius: 10,
                  background: "#E2E8F0",
                  overflow: "hidden",
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${passwordProgress}%`,
                    background:
                      passwordStatusColor,
                    borderRadius: 10,
                    transition:
                      "width 180ms ease, background 180ms ease",
                  }}
                />
              </div>

              <div
                style={{
                  color: BRAND.navy,
                  fontSize: 12,
                  fontWeight: 700,
                  marginBottom: 9,
                }}
              >
                Your password must include:
              </div>

              {passwordRequirements.map(
                (requirement) => (
                  <div
                    key={requirement.label}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      marginBottom: 7,
                      color: requirement.met
                        ? "#15803D"
                        : BRAND.muted,
                      fontSize: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 16,
                        height: 16,
                        flexShrink: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: "50%",
                        background:
                          requirement.met
                            ? "#DCFCE7"
                            : "transparent",
                        border:
                          requirement.met
                            ? "1px solid #86EFAC"
                            : `1px solid ${BRAND.border}`,
                        fontSize: 11,
                        fontWeight: 800,
                      }}
                    >
                      {requirement.met ? "✓" : ""}
                    </span>

                    <span>
                      {requirement.label}
                      <span
                        style={{
                          position: "absolute",
                          width: 1,
                          height: 1,
                          overflow: "hidden",
                          clipPath: "inset(50%)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {requirement.met
                          ? " — met"
                          : " — not met"}
                      </span>
                    </span>
                  </div>
                )
              )}

              <p
                style={{
                  margin: "12px 0 0",
                  color: BRAND.muted,
                  fontSize: 11,
                  lineHeight: 1.6,
                }}
              >
                For your protection, use a unique
                password that you do not use on
                other websites. A password manager
                can help you create and store one.
              </p>
            </div>
          </div>

          {/* CONFIRM PASSWORD */}

          <div style={{ marginBottom: 24 }}>
            <label
              htmlFor="confirmPassword"
              style={labelStyle}
            >
              Confirm Password
            </label>

            <div style={{ position: "relative" }}>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type={
                  showConfirmPassword
                    ? "text"
                    : "password"
                }
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(
                    event.target.value
                  )
                }
                required
                maxLength={
                  PASSWORD_POLICY.maxLength
                }
                disabled={loading}
                placeholder="Re-enter your password"
                aria-describedby="password-match-status"
                aria-invalid={
                  confirmPassword.length > 0 &&
                  !passwordsMatch
                }
                style={{
                  ...inputStyle,
                  paddingRight: 65,
                  borderColor:
                    confirmPassword.length > 0
                      ? passwordsMatch
                        ? "#86EFAC"
                        : "#FCA5A5"
                      : BRAND.border,
                }}
              />

              <button
                type="button"
                onClick={() =>
                  setShowConfirmPassword(
                    (current) => !current
                  )
                }
                disabled={loading}
                aria-label={
                  showConfirmPassword
                    ? "Hide confirmed password"
                    : "Show confirmed password"
                }
                style={passwordToggleStyle}
              >
                {showConfirmPassword
                  ? "Hide"
                  : "Show"}
              </button>
            </div>

            <div
              id="password-match-status"
              aria-live="polite"
            >
              {confirmPassword.length > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    fontSize: 12,
                    fontWeight: 600,
                    color: passwordsMatch
                      ? "#15803D"
                      : "#B91C1C",
                  }}
                >
                  {passwordsMatch
                    ? "✓ Passwords match"
                    : "Passwords do not match"}
                </div>
              )}
            </div>
          </div>

          {/* LEGAL ACCEPTANCE */}

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 11,
              padding: 15,
              marginBottom: 22,
              borderRadius: 10,
              border: `1px solid ${BRAND.border}`,
              background: BRAND.background,
            }}
          >
            <input
              id="legalAcceptance"
              type="checkbox"
              checked={legalAccepted}
              onChange={(event) =>
                setLegalAccepted(
                  event.target.checked
                )
              }
              required
              disabled={loading}
              style={{
                width: 18,
                height: 18,
                flexShrink: 0,
                marginTop: 3,
                accentColor: BRAND.darkTeal,
                cursor: "pointer",
              }}
            />

            <label
              htmlFor="legalAcceptance"
              style={{
                color: BRAND.darkNavy,
                fontSize: 13,
                lineHeight: 1.7,
                cursor: "pointer",
              }}
            >
              I confirm that I am at least 18 years
              old, agree to the{" "}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                style={legalLinkStyle}
              >
                Terms of Service
              </Link>
              , and acknowledge the{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                style={legalLinkStyle}
              >
                Privacy Policy
              </Link>
              .
            </label>
          </div>

          {/* CREATE ACCOUNT */}

          <button
            type="submit"
            disabled={!canSubmit}
            style={{
              width: "100%",
              padding: "14px 18px",
              borderRadius: 10,
              border: "none",
              background: canSubmit
                ? BRAND.darkTeal
                : BRAND.teal,
              color: BRAND.white,
              fontSize: 16,
              fontWeight: 800,
              cursor: canSubmit
                ? "pointer"
                : "not-allowed",
              opacity: canSubmit ? 1 : 0.65,
              boxShadow:
                "0 5px 14px rgba(39, 132, 130, 0.15)",
            }}
          >
            {loading
              ? "Creating Account..."
              : "Create Free Account"}
          </button>

          {/* SECURITY MESSAGE */}

          <p
            style={{
              margin: "13px 0 0",
              color: BRAND.muted,
              textAlign: "center",
              fontSize: 11,
              lineHeight: 1.6,
            }}
          >
            Your password helps protect your
            account and your family's information.
          </p>
        </form>

        {/* LOGIN */}

        <div
          style={{
            marginTop: 28,
            paddingTop: 24,
            borderTop: `1px solid ${BRAND.border}`,
            textAlign: "center",
          }}
        >
          <p
            style={{
              margin: 0,
              color: BRAND.muted,
              fontSize: 14,
            }}
          >
            Already have an account?
          </p>

          <Link
            href={loginUrl}
            style={{
              display: "inline-block",
              marginTop: 7,
              color: BRAND.darkTeal,
              fontSize: 15,
              fontWeight: 800,
              textDecoration: "none",
            }}
          >
            Log in
          </Link>
        </div>

        {/* BACK */}

        <div
          style={{
            marginTop: 28,
            textAlign: "center",
          }}
        >
          <button
            type="button"
            onClick={handleBack}
            disabled={loading}
            style={{
              border: "none",
              background: "transparent",
              padding: 0,
              color: BRAND.navy,
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {backLabel}
          </button>
        </div>
      </section>
    </main>
  );
}