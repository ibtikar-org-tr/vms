# Assembly messages inside the site

The assembly broadcast composer now offers `إشعارات داخل الموقع` as an independent channel. It is selected by default; email and Telegram start unchecked. Existing external channels remain selectable, including combinations.

Only assembly leadership may compose broadcasts. Each registered member gets a normal notification with its own unread/read state. Opening it displays the full subject, text and optional image inside the notification page. The authenticated details endpoint verifies that this particular account received the message. Guest accounts and accounts created after delivery cannot fetch it by guessing the identifier.

The full text and image URL are stored once in the existing announcement record. Recipient notifications contain a short fixed description and a link; image bytes remain in the existing shared image storage. No email/Telegram delivery jobs are created for the in-app channel. Database records, indexes, image storage and transfer still consume resources; this is not a storage-free channel. Exact usage depends on message frequency, member count and attachments.

Delivery processes 250 membership numbers per batch, with a persisted cursor, unique notification keys and atomic cursor/count updates. Retrying does not duplicate notifications. Existing continuation/queue processing and periodic operations jobs resume unfinished campaigns, including when the composing browser closes. The sender sees the delivered in-app count in progress and history. Delivered is not the same as read.

Migration: `database/vms/migrations/2026_11_26_3_assembly_in_app.sql`. The table is additive and idempotent; local migration, fresh bootstrap and isolated integration loaders include it. Apply with the existing local backup-and-migrate helper. Production deployment remains separate.

Verification covers authorization, channel validation, multiple batches, background continuation, deduplication, recipient-only message access, independent read state and absence of external delivery records. The main local browser review confirmed the independent selected channel and unchecked external channels; it did not send a message to the user's working local accounts.
