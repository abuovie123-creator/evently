"use client";

import React, { useState, useEffect } from "react";
import { LifeBuoy, CheckCircle2, Crown } from "lucide-react";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "./ui/Toast";
import { getTierCapabilities } from "@/lib/plans";

export function SupportTicketForm() {
    const [subject, setSubject] = useState("");
    const [description, setDescription] = useState("");
    const [priority, setPriority] = useState("medium");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);
    const [isPriorityTier, setIsPriorityTier] = useState(false);
    const { showToast } = useToast();
    const supabase = createClient();

    useEffect(() => {
        const checkTier = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user?.id) return;
            const { data: profile } = await supabase
                .from('profiles')
                .select('plan_id, subscription_end_date')
                .eq('id', session.user.id)
                .single();
            if (profile && getTierCapabilities(profile.plan_id, profile.subscription_end_date).hasPrioritySupport) {
                setIsPriorityTier(true);
                setPriority("high");
            }
        };
        checkTier();
    }, [supabase]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);

        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user?.id) {
            showToast("You must be logged in to submit a ticket", "error");
            setIsSubmitting(false);
            return;
        }

        const { error } = await supabase
            .from('support_tickets')
            .insert({
                user_id: session.user.id,
                subject,
                description,
                priority,
                status: 'open'
            });

        if (error) {
            console.error("Error submitting ticket:", error);
            showToast("Failed to submit ticket. Please try again.", "error");
        } else {
            setIsSuccess(true);
            showToast("Support ticket submitted successfully", "success");
            setSubject("");
            setDescription("");
        }
        setIsSubmitting(false);
    };

    if (isSuccess) {
        return (
            <Card className="p-8 md:p-12 text-center space-y-6 animate-in zoom-in-95 duration-500 rounded-2xl bg-surface border border-om-border/30 shadow-none">
                <div className="w-14 h-14 bg-charcoal/5 rounded-2xl flex items-center justify-center mx-auto border border-om-border/20">
                    <CheckCircle2 size={28} className="text-charcoal" />
                </div>
                <div className="space-y-2">
                    <h3 className="text-2xl md:text-3xl font-serif italic text-charcoal leading-tight">Ticket Submitted</h3>
                    <p className="text-xs text-[#6B5E4E] max-w-md mx-auto leading-relaxed font-sans">
                        Our support team has received your request and will get back to you in less than 24 hours.
                    </p>
                </div>
                <Button variant="outline" onClick={() => setIsSuccess(false)} className="w-full sm:w-auto rounded-xl px-8 h-11 border-charcoal text-charcoal hover:bg-charcoal hover:text-cream transition-all duration-300 uppercase tracking-[0.2em] text-[10px] font-bold">
                    Submit Another Ticket
                </Button>
            </Card>
        );
    }

    return (
        <Card className="p-6 md:p-8 space-y-6 rounded-2xl bg-surface border border-om-border/30 shadow-none" hover={false}>
            <div className="flex items-center gap-4 border-b border-om-border/20 pb-5">
                <div className="w-12 h-12 rounded-xl bg-cream flex items-center justify-center border border-om-border/40 text-charcoal shrink-0">
                    <LifeBuoy size={22} />
                </div>
                <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-2xl font-serif italic text-charcoal leading-tight">Support Center</h3>
                        {isPriorityTier && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 text-[9px] font-black uppercase tracking-widest">
                                <Crown size={10} /> 24/7 Priority Support
                            </span>
                        )}
                    </div>
                    <p className="text-xs font-sans text-[#6B5E4E] opacity-80">
                        {isPriorityTier
                            ? "As an Elite member, your tickets are fast-tracked to your dedicated account manager."
                            : "Let us know how we can help and we'll get to it in less than 24 hrs."}
                    </p>
                </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8B7355] ml-1">Subject</label>
                    <Input
                        required
                        placeholder="What can we help you with?"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="h-11 rounded-xl bg-transparent border-om-border/40 focus:border-charcoal focus:ring-0 text-charcoal placeholder:text-muted-foreground/40 transition-all font-sans text-sm"
                    />
                </div>

                <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8B7355] ml-1">Urgency</label>
                    <div className="grid grid-cols-3 gap-2.5">
                        {['low', 'medium', 'high'].map((p) => (
                            <button
                                key={p}
                                type="button"
                                onClick={() => setPriority(p)}
                                className={`h-10 rounded-xl text-[10px] font-bold uppercase tracking-[0.2em] transition-all border ${priority === p
                                    ? 'bg-charcoal text-cream border-charcoal'
                                    : 'bg-transparent border-om-border/30 text-[#6B5E4E]/70 hover:border-gold'
                                    }`}
                            >
                                {p}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8B7355] ml-1">Description</label>
                    <textarea
                        required
                        placeholder="Describe your issue or complaint..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={4}
                        className="w-full rounded-xl bg-transparent border border-om-border/40 focus:border-charcoal outline-none p-3.5 text-sm font-sans resize-none transition-all placeholder:text-muted-foreground/40 leading-relaxed"
                    />
                </div>

                <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-11 bg-charcoal hover:bg-forest text-cream font-bold uppercase tracking-[0.25em] text-[10px] rounded-xl transition-all duration-300 border border-charcoal shadow-none"
                >
                    {isSubmitting ? (
                        <div className="w-4 h-4 border-2 border-cream/20 border-t-cream rounded-full animate-spin mx-auto" />
                    ) : (
                        "Submit"
                    )}
                </Button>
            </form>
        </Card>
    );
}
