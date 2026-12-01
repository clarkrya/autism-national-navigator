
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from "firebase/firestore";

import {
  auth,
  db,
} from "./firebase";

/*
 * NAVIGATOR CONVERSATION REPOSITORY
 *
 * Conversations remain isolated by authenticated
 * user and saved child.
 */

export type SavedNavigatorMessageRole =
  | "user"
  | "navigator";

export type SavedNavigatorMessage = {
  id: string;
  role: SavedNavigatorMessageRole;
  text: string;
  createdAt: number;
  publicResultReference?: string;
};

type NavigatorMessageInput = {
  id: string;
  role: SavedNavigatorMessageRole;
  text: string;
  publicResultReference?: string | null;
};

const MAX_PUBLIC_RESULT_REFERENCE_LENGTH = 24000;

/*
 * VALIDATION
 */

function isValidDocumentId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 200 &&
    value.trim() === value &&
    value !== "." &&
    value !== ".." &&
    !/[\/\\\u0000-\u001F\u007F]/.test(value)
  );
}

function requireConversationAccess(
  userId: string,
  childId: string
): void {
  if (
    !isValidDocumentId(userId) ||
    !isValidDocumentId(childId)
  ) {
    throw new Error(
      "A valid user ID and child ID are required."
    );
  }

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== userId
  ) {
    throw new Error(
      "Your login session has changed. Please sign in again."
    );
  }
}

/*
 * PUBLIC RESULT REFERENCES
 *
 * The client treats references as opaque strings.
 * Signature, expiration, and ownership verification
 * must occur on the server.
 */

function normalizePublicResultReference(
  value: unknown
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  if (
    value.length === 0 ||
    value.length >
      MAX_PUBLIC_RESULT_REFERENCE_LENGTH
  ) {
    return undefined;
  }

  if (
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
  ) {
    return undefined;
  }

  return value;
}

/*
 * FIRESTORE REFERENCES
 */

function getConversationRef(
  userId: string,
  childId: string
) {
  return doc(
    db,
    "users",
    userId,
    "children",
    childId,
    "navigatorConversations",
    "current"
  );
}

function getMessagesCollectionRef(
  userId: string,
  childId: string
) {
  return collection(
    db,
    "users",
    userId,
    "children",
    childId,
    "navigatorConversations",
    "current",
    "messages"
  );
}

function timestampToMillis(
  value: unknown
): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }

  if (
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    return value;
  }

  return 0;
}

/*
 * SAVE MESSAGE
 */

export async function saveNavigatorMessage(
  userId: string,
  childId: string,
  message: NavigatorMessageInput
): Promise<void> {
  requireConversationAccess(
    userId,
    childId
  );

  const messageId =
    typeof message.id === "string"
      ? message.id.trim()
      : "";

  const text =
    typeof message.text === "string"
      ? message.text.trim()
      : "";

  if (!isValidDocumentId(messageId)) {
    throw new Error(
      "A valid Navigator message ID is required."
    );
  }

  if (!text) {
    throw new Error(
      "A Navigator message cannot be empty."
    );
  }

  if (
    message.role !== "user" &&
    message.role !== "navigator"
  ) {
    throw new Error(
      "Invalid Navigator message role."
    );
  }

  /*
   * Only Navigator responses may carry
   * public research references.
   */

  const publicResultReference =
    message.role === "navigator"
      ? normalizePublicResultReference(
          message.publicResultReference
        )
      : undefined;

  const conversationRef =
    getConversationRef(
      userId,
      childId
    );

  const messageRef = doc(
    getMessagesCollectionRef(
      userId,
      childId
    ),
    messageId
  );

  const batch = writeBatch(db);

  batch.set(
    conversationRef,
    {
      conversationId: "current",
      childId,
      updatedAt: serverTimestamp(),
    },
    {
      merge: true,
    }
  );

  batch.set(
    messageRef,
    {
      id: messageId,
      role: message.role,
      text,
      createdAt: serverTimestamp(),

      ...(publicResultReference
        ? {
            publicResultReference,
          }
        : {}),
    }
  );

  requireConversationAccess(
    userId,
    childId
  );

  await batch.commit();

  requireConversationAccess(
    userId,
    childId
  );
}

/*
 * LOAD CURRENT CONVERSATION
 */

export async function getNavigatorMessages(
  userId: string,
  childId: string
): Promise<SavedNavigatorMessage[]> {
  if (!userId || !childId) {
    return [];
  }

  requireConversationAccess(
    userId,
    childId
  );

  const messagesRef =
    getMessagesCollectionRef(
      userId,
      childId
    );

  const messagesQuery = query(
    messagesRef,
    orderBy(
      "createdAt",
      "asc"
    )
  );

  const snapshot =
    await getDocs(messagesQuery);

  requireConversationAccess(
    userId,
    childId
  );

  const messages: SavedNavigatorMessage[] = [];

  snapshot.forEach(messageDocument => {
    const data = messageDocument.data();

    const role = data.role;

    const text =
      typeof data.text === "string"
        ? data.text.trim()
        : "";

    if (
      (
        role !== "user" &&
        role !== "navigator"
      ) ||
      !text
    ) {
      return;
    }

    const publicResultReference =
      role === "navigator"
        ? normalizePublicResultReference(
            data.publicResultReference
          )
        : undefined;

    messages.push({
      id: messageDocument.id,

      role,

      text,

      createdAt: timestampToMillis(
        data.createdAt
      ),

      ...(publicResultReference
        ? {
            publicResultReference,
          }
        : {}),
    });
  });

  return messages;
}

/*
 * CLEAR CURRENT CONVERSATION
 *
 * Deleting messages also removes their stored
 * public research references.
 */

export async function clearNavigatorConversation(
  userId: string,
  childId: string
): Promise<void> {
  requireConversationAccess(
    userId,
    childId
  );

  const messagesRef =
    getMessagesCollectionRef(
      userId,
      childId
    );

  const snapshot =
    await getDocs(messagesRef);

  requireConversationAccess(
    userId,
    childId
  );

  const documents = snapshot.docs;

  for (
    let index = 0;
    index < documents.length;
    index += 450
  ) {
    requireConversationAccess(
      userId,
      childId
    );

    const batch = writeBatch(db);

    const chunk = documents.slice(
      index,
      index + 450
    );

    chunk.forEach(messageDocument => {
      batch.delete(
        messageDocument.ref
      );
    });

    await batch.commit();
  }

  requireConversationAccess(
    userId,
    childId
  );

  await deleteDoc(
    getConversationRef(
      userId,
      childId
    )
  );

  requireConversationAccess(
    userId,
    childId
  );
}
