-- Allow conversation participants to mark received messages as read (is_read = true)
-- Without this policy, RLS blocks UPDATEs on public.messages and unread counts never clear.

DROP POLICY IF EXISTS "Users can mark messages in their conversations as read" ON public.messages;
CREATE POLICY "Users can mark messages in their conversations as read"
    ON public.messages FOR UPDATE
    USING (
        sender_id != auth.uid() AND
        EXISTS (
            SELECT 1 FROM public.conversations
            WHERE id = messages.conversation_id
            AND (client_id = auth.uid() OR planner_id = auth.uid())
        )
    )
    WITH CHECK (
        sender_id != auth.uid() AND
        EXISTS (
            SELECT 1 FROM public.conversations
            WHERE id = messages.conversation_id
            AND (client_id = auth.uid() OR planner_id = auth.uid())
        )
    );
