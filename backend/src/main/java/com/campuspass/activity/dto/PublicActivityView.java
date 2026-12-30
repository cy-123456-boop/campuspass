package com.campuspass.activity.dto;

import java.time.LocalDateTime;
import java.util.List;

public record PublicActivityView(Long id, String title, String description, String location,
                                 LocalDateTime startTime, LocalDateTime endTime,
                                 List<TicketTypeView> ticketTypes) {
}
