package com.campuspass.activity.dto;

import java.time.LocalDateTime;
import java.util.List;

public record ActivityView(
        Long id,
        Long organizerId,
        String title,
        String description,
        String location,
        LocalDateTime startTime,
        LocalDateTime endTime,
        String status,
        String rejectReason,
        List<TicketTypeView> ticketTypes,
        LocalDateTime createdAt
) {
}
