
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "./firebase";

import { watchAuthState } from "./auth";

import {
  getCurrentJourney,
  getSavedChildren,
  type SavedChild,
  type SavedJourney,
} from "./journeyRepository";

/*
 * NAVIGATOR JOURNEY CONTEXT
 *
 * Read-only access to the authenticated family's
 * saved children and active Journey.
 */

export type NavigatorJourneyContext = {
  children: SavedChild[];

  selectedChildId: string;

  selectedChild: SavedChild | null;

  currentJourney: SavedJourney | null;

  currentUserId: string;

  loading: boolean;

  error: string;

  setSelectedChildId: (
    childId: string
  ) => void;

  refresh: () => Promise<void>;
};

export function useNavigatorJourneyContext():
  NavigatorJourneyContext {

  const [children, setChildren] =
    useState<SavedChild[]>([]);

  const [
    selectedChildId,
    setSelectedChildIdState,
  ] = useState("");

  const [
    currentJourney,
    setCurrentJourney,
  ] = useState<SavedJourney | null>(
    null
  );

  const [
    currentUserId,
    setCurrentUserId,
  ] = useState("");

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const mountedRef =
    useRef(false);

  const requestVersionRef =
    useRef(0);

  const activeUserIdRef =
    useRef("");

  /*
   * REQUEST VALIDATION
   *
   * Prevent outdated requests from updating
   * another account or child's context.
   */

  const isCurrentRequest =
    useCallback(
      (
        userId: string,
        version: number
      ): boolean => {
        return (
          mountedRef.current &&
          requestVersionRef.current ===
            version &&
          activeUserIdRef.current ===
            userId &&
          auth.currentUser?.uid ===
            userId
        );
      },
      []
    );

  /*
   * LOAD ACCOUNT CONTEXT
   */

  const loadAccountContext =
    useCallback(
      async (
        userId: string,
        preferredChildId?: string
      ): Promise<void> => {

        if (
          !mountedRef.current ||
          !userId ||
          activeUserIdRef.current !==
            userId ||
          auth.currentUser?.uid !==
            userId
        ) {
          return;
        }

        const version =
          ++requestVersionRef.current;

        setLoading(true);
        setError("");
        setCurrentJourney(null);

        try {
          const savedChildren =
            await getSavedChildren(
              userId
            );

          if (
            !isCurrentRequest(
              userId,
              version
            )
          ) {
            return;
          }

          if (
            savedChildren.length === 0
          ) {
            setChildren([]);
            setSelectedChildIdState("");
            setCurrentJourney(null);

            return;
          }

          let childIdToUse = "";

          let journeyToUse:
            SavedJourney | null = null;

          /*
           * Preserve the preferred child
           * when that child still exists.
           */

          const preferredChildExists =
            Boolean(
              preferredChildId &&
              savedChildren.some(
                child =>
                  child.childId ===
                  preferredChildId
              )
            );

          if (
            preferredChildId &&
            preferredChildExists
          ) {
            childIdToUse =
              preferredChildId;

            journeyToUse =
              await getCurrentJourney(
                userId,
                childIdToUse
              );

            if (
              !isCurrentRequest(
                userId,
                version
              )
            ) {
              return;
            }

          } else {

            /*
             * Otherwise select the first
             * child with an active Journey.
             */

            for (
              const child of savedChildren
            ) {
              const savedJourney =
                await getCurrentJourney(
                  userId,
                  child.childId
                );

              if (
                !isCurrentRequest(
                  userId,
                  version
                )
              ) {
                return;
              }

              if (savedJourney) {
                childIdToUse =
                  child.childId;

                journeyToUse =
                  savedJourney;

                break;
              }
            }
          }

          /*
           * Children exist, but none
           * have an active Journey.
           */

          if (!childIdToUse) {
            childIdToUse =
              savedChildren[0].childId;

            journeyToUse = null;
          }

          if (
            !isCurrentRequest(
              userId,
              version
            )
          ) {
            return;
          }

          setChildren(savedChildren);

          setSelectedChildIdState(
            childIdToUse
          );

          setCurrentJourney(
            journeyToUse
          );

        } catch {
          if (
            !isCurrentRequest(
              userId,
              version
            )
          ) {
            return;
          }

          console.error(
            "Unable to load Navigator account context."
          );

          setChildren([]);
          setSelectedChildIdState("");
          setCurrentJourney(null);

          setError(
            "We couldn't load your saved Journey information."
          );

        } finally {
          if (
            isCurrentRequest(
              userId,
              version
            )
          ) {
            setLoading(false);
          }
        }
      },
      [isCurrentRequest]
    );

  /*
   * AUTHENTICATION WATCH
   */

  useEffect(() => {
    mountedRef.current = true;

    let active = true;

    const unsubscribe =
      watchAuthState(user => {
        if (
          !active ||
          !mountedRef.current
        ) {
          return;
        }

        /*
         * Invalidate all outstanding
         * requests before changing accounts.
         */

        requestVersionRef.current++;

        const nextUserId =
          user?.uid || "";

        activeUserIdRef.current =
          nextUserId;

        setCurrentUserId(
          nextUserId
        );

        /*
         * Immediately clear previous
         * account information.
         */

        setChildren([]);
        setSelectedChildIdState("");
        setCurrentJourney(null);
        setError("");

        if (!nextUserId) {
          setLoading(false);

          return;
        }

        setLoading(true);

        void loadAccountContext(
          nextUserId
        );
      });

    return () => {
      active = false;

      mountedRef.current = false;

      requestVersionRef.current++;

      activeUserIdRef.current = "";

      unsubscribe();
    };
  }, [loadAccountContext]);

  /*
   * CHANGE SELECTED CHILD
   */

  const setSelectedChildId =
    useCallback(
      (childId: string): void => {

        if (
          !mountedRef.current ||
          !childId ||
          !currentUserId ||
          activeUserIdRef.current !==
            currentUserId ||
          auth.currentUser?.uid !==
            currentUserId
        ) {
          return;
        }

        const childExists =
          children.some(
            child =>
              child.childId === childId
          );

        if (!childExists) {
          return;
        }

        if (
          childId === selectedChildId
        ) {
          return;
        }

        const userId =
          currentUserId;

        const version =
          ++requestVersionRef.current;

        setSelectedChildIdState(
          childId
        );

        setCurrentJourney(null);
        setError("");
        setLoading(true);

        async function loadSelectedJourney() {
          try {
            const savedJourney =
              await getCurrentJourney(
                userId,
                childId
              );

            if (
              !isCurrentRequest(
                userId,
                version
              )
            ) {
              return;
            }

            setCurrentJourney(
              savedJourney
            );

          } catch {
            if (
              !isCurrentRequest(
                userId,
                version
              )
            ) {
              return;
            }

            console.error(
              "Unable to load Navigator Journey context."
            );

            setCurrentJourney(null);

            setError(
              "We couldn't load this child's current Journey."
            );

          } finally {
            if (
              isCurrentRequest(
                userId,
                version
              )
            ) {
              setLoading(false);
            }
          }
        }

        void loadSelectedJourney();
      },
      [
        children,
        currentUserId,
        selectedChildId,
        isCurrentRequest,
      ]
    );

  /*
   * REFRESH ACCOUNT CONTEXT
   */

  const refresh =
    useCallback(
      async (): Promise<void> => {
        if (
          !mountedRef.current ||
          !currentUserId ||
          activeUserIdRef.current !==
            currentUserId ||
          auth.currentUser?.uid !==
            currentUserId
        ) {
          return;
        }

        await loadAccountContext(
          currentUserId,
          selectedChildId
        );
      },
      [
        currentUserId,
        selectedChildId,
        loadAccountContext,
      ]
    );

  /*
   * ACCOUNT ISOLATION
   *
   * Do not expose previously loaded information
   * if the authenticated account has changed.
   */

  const accountMatches =
    Boolean(currentUserId) &&
    auth.currentUser?.uid ===
      currentUserId;

  const visibleChildren =
    accountMatches
      ? children
      : [];

  const visibleSelectedChildId =
    accountMatches
      ? selectedChildId
      : "";

  const selectedChild =
    visibleChildren.find(
      child =>
        child.childId ===
        visibleSelectedChildId
    ) ?? null;

  /*
   * RETURN CONTEXT
   */

  return {
    children: visibleChildren,

    selectedChildId:
      visibleSelectedChildId,

    selectedChild,

    currentJourney:
      accountMatches
        ? currentJourney
        : null,

    currentUserId:
      accountMatches
        ? currentUserId
        : "",

    loading:
      loading ||
      Boolean(
        auth.currentUser &&
        !accountMatches
      ),

    error:
      accountMatches
        ? error
        : "",

    setSelectedChildId,

    refresh,
  };
}
