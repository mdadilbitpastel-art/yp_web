"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { logoutEverywhere } from "@/lib/logout";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { blockIfOffline, showRequestError } from "@/lib/offlineToast";


type LogoutButtonProps = {
  className?: string;
};

export default function LogoutButton({ className = "" }: LogoutButtonProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const router = useRouter();
  const queryClient = useQueryClient(); // TanStack

  const openModal = () => setIsModalOpen(true);

  const closeModal = () => {
    if (isLoggingOut) return;
    setIsModalOpen(false);
  };

  const handleLogout = async () => {
    if (blockIfOffline()) return;
    try {
      setIsLoggingOut(true);

      await logoutEverywhere(queryClient);
      router.replace("/auth");
    } catch (err) {
      console.error("Logout error:", err);
      showRequestError(err, "Could not log out. Please try again.");
    } finally {
      setIsLoggingOut(false);
      setIsModalOpen(false);
    }
  };

  return (
    <>
      <button
        onClick={openModal}
        className={`btn-gradient min-w-[190px] flex items-center justify-center gap-2 cursor-pointer ${className}`}
      >
        <LogOut size={20} />
        Logout
      </button>

      <ConfirmModal
        isOpen={isModalOpen}
        onClose={closeModal}
        onConfirm={handleLogout}
        icon={<LogOut />}
        iconVariant="danger"
        title="Confirmation"
        message="Are you sure?"
        confirmText="Yes"
        cancelText="No"
        isLoading={isLoggingOut}
        loadingText="Logging out..."
      />
    </>
  );
}
