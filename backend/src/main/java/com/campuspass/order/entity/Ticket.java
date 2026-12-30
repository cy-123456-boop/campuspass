package com.campuspass.order.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("ticket")
public class Ticket {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String ticketCode;

    private Long orderId;

    private Long userId;

    private Long activityId;

    private String status;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
