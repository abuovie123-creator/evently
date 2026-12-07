"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { BookingCountdown } from "@/components/BookingCountdown";
import {
    ArrowLeft,
    Calendar,
    Check,
    Clock,
    Loader2,
    MapPin,
    MessageCircle,
    Search,
    X,
    XCircle,
} from "lucide-react";

interface PlannerBooking {
    id: string;
    client_id: string;
    client_name: string;
    client_location: string;
    event_type: string;
    event_date: string;
    created_at: string;
    status: string;
    budget?: string;
    description?: string;
    decline_reason?: string;
}

export default function PlannerBookingsPage() {
    const { showToast } = useToast();
    const supabase = createClient();

    const [isLoading, setIsLoading] = useState(true);
    const [bookings, setBookings] = useState<PlannerBooking[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
    const [monthFilter, setMonthFilter] = useState("");
    const [dateFilter, setDateFilter] = useState("");

    const [selectedBooking, setSelectedBooking] = useState<PlannerBooking | null>(null);
    const [showDeclineInput, setShowDeclineInput] = useState(false);
    const [declineReason, setDeclineReason] = useState("");
    const [isUpdating, setIsUpdating] = useState(false);

    const fetchBookings = useCallback(async (uid: string) => {
        const { data, error } = await supabase
            .from("bookings")
            .select("*, client:profiles!bookings_client_id_fkey(full_name, location)")
            .eq("planner_id", uid)
            .order("created_at", { ascending: false });

        if (error) {
            console.error("Error fetching planner bookings:", error);
            showToast("Failed to load bookings", "error");
        } else {
            setBookings(
                (data || []).map((b: any) => ({
                    id: b.id,
                    client_id: b.client_id,
                    client_name: b.client?.full_name || "Client",
                    client_location: b.client?.location || "N/A",
                    event_type: b.event_type || "Event",
                    event_date: b.event_date || "",
                    created_at: b.created_at,
                    status: (b.status || "pending").toLowerCase(),
                    budget: b.budget,
                    description: b.description,
                    decline_reason: b.decline_reason,
                }))
            );
        }
        setIsLoading(false);
    }, [supabase, showToast]);

    useEffect(() => {
        let channel: ReturnType<typeof supabase.channel> | null = null;

        const init = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) {
                window.location.href = "/auth/login";
                return;
            }
            const uid = session.user.id;
            await fetchBookings(uid);

            channel = supabase
                .channel("planner_bookings_page_realtime")
                .on(
                    "postgres_changes",
                    { event: "*", schema: "public", table: "bookings", filter: `planner_id=eq.${uid}` },
                    () => fetchBookings(uid)
                )
                .subscribe();
        };

        init();

        return () => {
            if (channel) supabase.removeChannel(channel);
        };
    }, [supabase, fetchBookings]);

    const handleStatusUpdate = async (bookingId: string, status: "approved" | "rejected", reason?: string) => {
        setIsUpdating(true);
        const updatePayload: Record<string, any> = { status };
        if (reason) updatePayload.decline_reason = reason;

        const { error } = await supabase
            .from("bookings")
            .update(updatePayload)
            .eq("id", bookingId);

        if (error) {
            console.error("Error updating booking:", error);
            showToast("Failed to update booking status", "error");
        } else {
            showToast(`Booking ${status === "approved" ? "accepted" : "declined"}`, "success");
            setBookings(prev =>
                prev.map(b =>
                    b.id === bookingId
                        ? { ...b, status, decline_reason: reason || b.decline_reason }
                        : b
                )
            );
            setSelectedBooking(null);
            setShowDeclineInput(false);
            setDeclineReason("");
        }
        setIsUpdating(false);
    };

    const statusCounts = useMemo(() => {
        return {
            all: bookings.length,
            pending: bookings.filter(b => b.status === "pending").length,
            approved: bookings.filter(b => b.status === "approved").length,
            rejected: bookings.filter(b => b.status === "rejected").length,
        };
    }, [bookings]);

    const filteredBookings = useMemo(() => {
        return bookings.filter(b => {
            if (statusFilter !== "all" && b.status !== statusFilter) return false;

            if (searchQuery) {
                const q = searchQuery.toLowerCase();
                const matches =
                    b.client_name.toLowerCase().includes(q) ||
                    b.event_type.toLowerCase().includes(q) ||
                    b.client_location.toLowerCase().includes(q);
                if (!matches) return false;
            }

            if (dateFilter && !b.event_date.startsWith(dateFilter)) return false;
            if (monthFilter && !b.event_date.startsWith(monthFilter)) return false;

            return true;
        });
    }, [bookings, statusFilter, searchQuery, dateFilter, monthFilter]);

    if (isLoading) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="animate-spin text-charcoal w-8 h-8" />
            </div>
        );
    }

    return (
        <main className="space-y-8 animate-in fade-in duration-700 max-w-6xl mx-auto w-full min-w-0">
            <div className="flex flex-col gap-6 border-b border-om-border/20 pb-8">
                <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                    <Link href="/dashboard/planner" className="shrink-0">
                        <button className="h-12 w-12 rounded-xl p-0 flex items-center justify-center border border-om-border/30 text-charcoal hover:bg-charcoal hover:text-cream transition-all duration-300 bg-surface">
                            <ArrowLeft size={20} />
                        </button>
                    </Link>
                    <div className="space-y-1.5 min-w-0">
                        <h1 className="text-3xl sm:text-4xl font-sans font-semibold tracking-tight text-charcoal leading-none">
                            Bookings
                        </h1>
                        <p className="text-[11px] font-sans uppercase tracking-[0.2em] text-[#6B5E4E] opacity-80">
                            Review, filter, and respond to client booking requests.
                        </p>
                    </div>
                </div>

                {/* Filters */}
                <div className="flex flex-col gap-4 w-full min-w-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 w-full min-w-0">
                        <div className="relative w-full min-w-0 sm:col-span-2 xl:col-span-1">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-charcoal/40 pointer-events-none" size={16} />
                            <Input
                                placeholder="Search client, event type, or location..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 h-12 w-full min-w-0 max-w-full box-border rounded-xl bg-surface border-om-border/30 focus:border-charcoal font-sans text-sm"
                            />
                        </div>
                        <div className="relative w-full min-w-0 overflow-hidden rounded-xl">
                            <Input
                                type="month"
                                title="Filter by month"
                                value={monthFilter}
                                onChange={(e) => {
                                    setMonthFilter(e.target.value);
                                    setDateFilter("");
                                }}
                                className="block h-12 w-full min-w-0 max-w-full box-border overflow-hidden appearance-none px-3 rounded-xl bg-surface border-om-border/30 focus:border-charcoal font-sans text-sm text-charcoal/80 cursor-pointer [&::-webkit-date-and-time-value]:text-left [&::-webkit-datetime-edit]:min-w-0 [&::-webkit-datetime-edit]:overflow-hidden"
                            />
                        </div>
                        <div className="relative w-full min-w-0 overflow-hidden rounded-xl">
                            <Input
                                type="date"
                                title="Filter by specific date"
                                value={dateFilter}
                                onChange={(e) => {
                                    setDateFilter(e.target.value);
                                    setMonthFilter("");
                                }}
                                className="block h-12 w-full min-w-0 max-w-full box-border overflow-hidden appearance-none px-3 rounded-xl bg-surface border-om-border/30 focus:border-charcoal font-sans text-sm text-charcoal/80 cursor-pointer [&::-webkit-date-and-time-value]:text-left [&::-webkit-datetime-edit]:min-w-0 [&::-webkit-datetime-edit]:overflow-hidden"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 bg-surface border border-om-border/30 rounded-xl p-1 w-full sm:w-auto gap-1">
                            {(["all", "pending", "approved", "rejected"] as const).map(status => (
                                <button
                                    key={status}
                                    onClick={() => setStatusFilter(status)}
                                    className={`px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-lg transition-all text-center ${
                                        statusFilter === status
                                            ? "bg-charcoal text-cream shadow-sm"
                                            : "text-charcoal/60 hover:text-charcoal hover:bg-charcoal/5"
                                    }`}
                                >
                                    {status} ({statusCounts[status]})
                                </button>
                            ))}
                        </div>

                        {(searchQuery || monthFilter || dateFilter || statusFilter !== "all") && (
                            <button
                                onClick={() => {
                                    setSearchQuery("");
                                    setMonthFilter("");
                                    setDateFilter("");
                                    setStatusFilter("all");
                                }}
                                className="text-xs font-semibold text-charcoal/70 hover:text-charcoal underline"
                            >
                                Clear filters
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Bookings List */}
            {filteredBookings.length === 0 ? (
                <div className="py-20 text-center bg-surface/50 border border-om-border/20 rounded-2xl">
                    <Calendar className="mx-auto text-charcoal/20 mb-4" size={40} />
                    <p className="text-xl font-serif text-charcoal/70">No bookings found.</p>
                    <p className="text-xs text-charcoal/50 uppercase tracking-widest mt-2">
                        Try adjusting your search or filters
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredBookings.map(booking => {
                        const isApproved = booking.status === "approved";
                        const isPending = booking.status === "pending";
                        return (
                            <div
                                key={booking.id}
                                className="group bg-surface border border-om-border/30 p-6 rounded-2xl hover:border-gold/50 transition-all duration-300 hover:shadow-lg flex flex-col justify-between gap-5"
                            >
                                <div className="space-y-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <div
                                            className={`p-3 rounded-xl flex items-center justify-center shrink-0 ${
                                                isApproved
                                                    ? "bg-green-500/10 text-green-600"
                                                    : isPending
                                                    ? "bg-amber-500/10 text-amber-600"
                                                    : "bg-red-500/10 text-red-600"
                                            }`}
                                        >
                                            {isApproved ? (
                                                <Check size={20} />
                                            ) : isPending ? (
                                                <Clock size={20} />
                                            ) : (
                                                <XCircle size={20} />
                                            )}
                                        </div>
                                        <span
                                            className={`px-3 py-1 text-[10px] font-bold uppercase tracking-widest rounded-full border ${
                                                isApproved
                                                    ? "bg-green-500/10 border-green-500/20 text-green-700"
                                                    : isPending
                                                    ? "bg-amber-500/10 border-amber-500/20 text-amber-700"
                                                    : "bg-red-500/10 border-red-500/20 text-red-700"
                                            }`}
                                        >
                                            {booking.status}
                                        </span>
                                    </div>

                                    <div className="space-y-1.5">
                                        <h3 className="text-xl font-serif font-semibold text-charcoal leading-tight">
                                            {booking.event_type}
                                        </h3>
                                        <p className="text-xs font-medium text-charcoal/80">
                                            Client: {booking.client_name}
                                        </p>
                                        <p className="text-xs text-charcoal/60 flex items-center gap-1.5">
                                            <Calendar size={12} />
                                            {booking.event_date
                                                ? new Date(booking.event_date).toLocaleDateString("en-US", {
                                                      weekday: "short",
                                                      year: "numeric",
                                                      month: "short",
                                                      day: "numeric",
                                                  })
                                                : "Date TBD"}
                                        </p>
                                        <p className="text-xs text-charcoal/60 flex items-center gap-1.5">
                                            <MapPin size={12} />
                                            {booking.client_location}
                                        </p>
                                        {booking.budget && (
                                            <p className="text-xs font-semibold text-charcoal/80 pt-1">
                                                Budget: {booking.budget}
                                            </p>
                                        )}
                                    </div>

                                    {isApproved && booking.event_date && (
                                        <BookingCountdown eventDate={booking.event_date} />
                                    )}
                                </div>

                                <div className="flex items-center gap-2 pt-3 border-t border-om-border/20">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            setSelectedBooking(booking);
                                            setShowDeclineInput(false);
                                            setDeclineReason("");
                                        }}
                                        className="flex-1 text-xs font-bold"
                                    >
                                        {isPending ? "Review Request" : "View Details"}
                                    </Button>
                                    {isApproved && (
                                        <Link href="/dashboard/messages">
                                            <Button size="sm" className="bg-charcoal text-cream hover:bg-charcoal/90 text-xs">
                                                <MessageCircle size={14} className="mr-1" /> Chat
                                            </Button>
                                        </Link>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Booking Detail Modal */}
            {selectedBooking && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
                    <div
                        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
                        onClick={() => setSelectedBooking(null)}
                    />
                    <Card
                        className="relative w-full max-w-lg p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-200 border-foreground/10 shadow-2xl bg-background"
                        hover={false}
                    >
                        <button
                            onClick={() => setSelectedBooking(null)}
                            className="absolute top-5 right-5 p-2 text-muted-foreground hover:text-foreground hover:bg-foreground/5 rounded-full transition-all"
                        >
                            <X size={20} />
                        </button>

                        <div className="flex items-center gap-4 pr-8">
                            <div className="p-3 bg-charcoal/5 rounded-2xl shrink-0">
                                <Calendar className="text-charcoal" size={24} />
                            </div>
                            <div>
                                <h3 className="text-2xl font-black tracking-tight text-charcoal">
                                    {selectedBooking.event_type}
                                </h3>
                                <p className="text-sm text-muted-foreground">
                                    Inquiry from {selectedBooking.client_name}
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 py-5 border-y border-foreground/10">
                            <div>
                                <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">
                                    Event Date
                                </p>
                                <p className="text-sm font-bold text-charcoal">
                                    {selectedBooking.event_date
                                        ? new Date(selectedBooking.event_date).toLocaleDateString()
                                        : "TBD"}
                                </p>
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">
                                    Location
                                </p>
                                <p className="text-sm font-bold text-charcoal">
                                    {selectedBooking.client_location}
                                </p>
                            </div>
                            {selectedBooking.budget && (
                                <div className="col-span-2">
                                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">
                                        Budget
                                    </p>
                                    <p className="text-sm font-bold text-charcoal">{selectedBooking.budget}</p>
                                </div>
                            )}
                            {selectedBooking.description && (
                                <div className="col-span-2">
                                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">
                                        Event Details
                                    </p>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        {selectedBooking.description}
                                    </p>
                                </div>
                            )}
                            {selectedBooking.decline_reason && (
                                <div className="col-span-2">
                                    <p className="text-[10px] font-black text-red-600 uppercase tracking-widest mb-1">
                                        Decline Reason
                                    </p>
                                    <p className="text-xs text-charcoal/80">{selectedBooking.decline_reason}</p>
                                </div>
                            )}
                        </div>

                        {selectedBooking.status === "pending" && (
                            <div className="space-y-4">
                                {showDeclineInput ? (
                                    <div className="space-y-4">
                                        <div className="space-y-2">
                                            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                                                Optional Reason for Declining
                                            </p>
                                            <Input
                                                placeholder="e.g., Not available on this date..."
                                                value={declineReason}
                                                onChange={(e) => setDeclineReason(e.target.value)}
                                                autoFocus
                                            />
                                        </div>
                                        <div className="flex gap-3">
                                            <Button
                                                variant="outline"
                                                className="flex-1"
                                                onClick={() => setShowDeclineInput(false)}
                                                disabled={isUpdating}
                                            >
                                                Cancel
                                            </Button>
                                            <Button
                                                className="flex-1 bg-red-600 hover:bg-red-700 text-white"
                                                onClick={() =>
                                                    handleStatusUpdate(selectedBooking.id, "rejected", declineReason)
                                                }
                                                disabled={isUpdating}
                                            >
                                                Confirm Decline
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex gap-3">
                                        <Button
                                            variant="outline"
                                            className="flex-1 border-red-500/30 text-red-600 hover:bg-red-500/5"
                                            onClick={() => setShowDeclineInput(true)}
                                            disabled={isUpdating}
                                        >
                                            Decline Request
                                        </Button>
                                        <Button
                                            className="flex-1 bg-charcoal text-cream hover:bg-charcoal/90"
                                            onClick={() => handleStatusUpdate(selectedBooking.id, "approved")}
                                            disabled={isUpdating}
                                        >
                                            Accept Booking
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                    </Card>
                </div>
            )}
        </main>
    );
}
