package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.RevokedToken;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RevokedTokenRepository extends JpaRepository<RevokedToken, String> {
}
